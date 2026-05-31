import crypto from "node:crypto";
import { getDb } from "./db";

export type ProjectSummary = {
  id: string;
  organization_id: string;
  name: string;
  disabled: boolean;
  max_api_keys: number;
  created_at: Date;
};

export type OrganizationWithProjects = {
  id: string;
  name: string;
  created_at: Date;
  projects: ProjectSummary[];
};

export type ApiKeyRow = {
  id: string;
  key_prefix: string;
  revoked_at: Date | null;
  disabled: boolean;
  created_at: Date;
  last_used_at: Date | null;
};

export type ExecutionRow = {
  id: string;
  language: string;
  version: string;
  status_code: number;
  success: boolean;
  duration_ms: number | null;
  stdout_log_url: string | null;
  stderr_log_url: string | null;
  created_at: Date;
};

export type AdminOverview = {
  users: Array<{ id: string; email: string; role: string; created_at: Date }>;
  organizations: Array<{ id: string; name: string; created_at: Date }>;
  projects: Array<{ id: string; name: string; disabled: boolean; max_api_keys: number; created_at: Date }>;
  requests: Array<{
    id: string;
    project_id: string;
    requested_by_email: string;
    requested_rpm: number;
    requested_concurrency: number;
    use_case: string;
    status: string;
    created_at: Date;
  }>;
};

export async function getOrganizationsAndProjects(): Promise<OrganizationWithProjects[]> {
  const db = getDb();
  if (!db) {
    return [];
  }

  const organizations = await db.query<{ id: string; name: string; created_at: Date }>(
    "SELECT id, name, created_at FROM organizations ORDER BY created_at DESC LIMIT 25"
  );
  const projects = await db.query<ProjectSummary>(
    "SELECT id, organization_id, name, disabled, max_api_keys, created_at FROM projects ORDER BY created_at DESC LIMIT 100"
  );

  return organizations.rows.map((org) => ({
    ...org,
    projects: projects.rows.filter((project) => project.organization_id === org.id)
  }));
}

export async function getApiKeys(projectId: string | null): Promise<ApiKeyRow[]> {
  const db = getDb();
  if (!db || !projectId) {
    return [];
  }

  const result = await db.query<ApiKeyRow>(
    `SELECT id, key_prefix, revoked_at, disabled, created_at, last_used_at
     FROM api_keys
     WHERE project_id = $1
     ORDER BY created_at DESC
     LIMIT 100`,
    [projectId]
  );

  return result.rows;
}

export async function createApiKey(projectId: string, createdByEmail: string) {
  const db = getDb();
  if (!db) {
    throw new Error("DATABASE_URL is required to create API keys");
  }

  const token = `ck_${crypto.randomBytes(24).toString("hex")}`;
  const secret = process.env.API_KEY_HASH_SECRET || "change-me";
  const hash = crypto.scryptSync(token, secret, 64).toString("hex");
  const prefix = token.slice(0, 12);

  await db.query(
    `INSERT INTO api_keys (project_id, key_hash, key_prefix, created_by_email)
     VALUES ($1, $2, $3, $4)`,
    [projectId, hash, prefix, createdByEmail]
  );

  return token;
}

export async function revokeApiKey(id: string) {
  const db = getDb();
  if (!db) {
    return;
  }

  await db.query("UPDATE api_keys SET revoked_at = NOW(), disabled = TRUE WHERE id = $1", [id]);
}

export async function getRecentExecutions(projectId: string | null): Promise<ExecutionRow[]> {
  const db = getDb();
  if (!db || !projectId) {
    return [];
  }

  const result = await db.query<ExecutionRow>(
    `SELECT id, language, version, status_code, success, duration_ms, stdout_log_url, stderr_log_url, created_at
     FROM executions
     WHERE project_id = $1
     ORDER BY created_at DESC
     LIMIT 50`,
    [projectId]
  );

  return result.rows;
}

export async function createLimitIncreaseRequest(input: {
  projectId: string;
  email: string;
  rpm: number;
  concurrency: number;
  useCase: string;
}) {
  const db = getDb();
  if (!db) {
    return;
  }

  await db.query(
    `INSERT INTO limit_increase_requests (project_id, requested_by_email, requested_rpm, requested_concurrency, use_case)
     VALUES ($1, $2, $3, $4, $5)`,
    [input.projectId, input.email, input.rpm, input.concurrency, input.useCase]
  );
}

export async function getUsagePlaceholder(projectId: string | null) {
  const db = getDb();
  if (!db || !projectId) {
    return {
      totalExecutions24h: 0,
      successRate24h: 0,
      p95LatencyMs24h: 0
    };
  }

  const aggregate = await db.query<{ total: number; success_ratio: number; p95: number }>(
    `SELECT
      COUNT(*)::int AS total,
      COALESCE(AVG(CASE WHEN success THEN 1 ELSE 0 END), 0) AS success_ratio,
      COALESCE(PERCENTILE_DISC(0.95) WITHIN GROUP (ORDER BY COALESCE(duration_ms, 0)), 0) AS p95
    FROM executions
    WHERE project_id = $1 AND created_at > NOW() - INTERVAL '24 hours'`,
    [projectId]
  );

  const row = aggregate.rows[0];
  return {
    totalExecutions24h: Number(row.total || 0),
    successRate24h: Math.round(Number(row.success_ratio || 0) * 10000) / 100,
    p95LatencyMs24h: Number(row.p95 || 0)
  };
}

export async function getAdminOverview(): Promise<AdminOverview> {
  const db = getDb();
  if (!db) {
    return {
      users: [],
      organizations: [],
      projects: [],
      requests: []
    };
  }

  const [users, organizations, projects, requests] = await Promise.all([
    db.query<{ id: string; email: string; role: string; created_at: Date }>(
      "SELECT id, email, role, created_at FROM users ORDER BY created_at DESC LIMIT 50"
    ),
    db.query<{ id: string; name: string; created_at: Date }>(
      "SELECT id, name, created_at FROM organizations ORDER BY created_at DESC LIMIT 50"
    ),
    db.query<{ id: string; name: string; disabled: boolean; max_api_keys: number; created_at: Date }>(
      "SELECT id, name, disabled, max_api_keys, created_at FROM projects ORDER BY created_at DESC LIMIT 100"
    ),
    db.query<{
      id: string;
      project_id: string;
      requested_by_email: string;
      requested_rpm: number;
      requested_concurrency: number;
      use_case: string;
      status: string;
      created_at: Date;
    }>(
      "SELECT id, project_id, requested_by_email, requested_rpm, requested_concurrency, use_case, status, created_at FROM limit_increase_requests ORDER BY created_at DESC LIMIT 100"
    )
  ]);

  return {
    users: users.rows,
    organizations: organizations.rows,
    projects: projects.rows,
    requests: requests.rows
  };
}

export async function reviewLimitRequest(id: string, status: "approved" | "denied", adminNote: string) {
  const db = getDb();
  if (!db) {
    return;
  }

  await db.query(
    `UPDATE limit_increase_requests
     SET status = $2, admin_note = $3, reviewed_at = NOW()
     WHERE id = $1`,
    [id, status, adminNote]
  );
}

export async function updateProjectControls(input: { projectId: string; maxApiKeys: number; disabled: boolean }) {
  const db = getDb();
  if (!db) {
    return;
  }

  await db.query("UPDATE projects SET max_api_keys = $2, disabled = $3 WHERE id = $1", [
    input.projectId,
    input.maxApiKeys,
    input.disabled
  ]);
}
