import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createApiKey, getApiKeys, getOrganizationsAndProjects, revokeApiKey } from "@/lib/data";
import { getSession } from "@/lib/session";

async function createApiKeyAction(formData: FormData) {
  "use server";

  const session = await getSession();
  if (!session) {
    redirect("/login");
  }

  const projectId = String(formData.get("project_id") || "");
  if (!projectId) {
    redirect("/api-keys?error=missing_project");
  }

  const token = await createApiKey(projectId, session.email);
  const cookieStore = await cookies();
  cookieStore.set("new_api_key", token, { path: "/api-keys", httpOnly: true, sameSite: "lax" });
  redirect(`/api-keys?project_id=${encodeURIComponent(projectId)}`);
}

async function revokeApiKeyAction(formData: FormData) {
  "use server";

  const id = String(formData.get("id") || "");
  const projectId = String(formData.get("project_id") || "");
  if (id) {
    await revokeApiKey(id);
  }
  redirect(`/api-keys?project_id=${encodeURIComponent(projectId)}`);
}

export default async function ApiKeysPage({
  searchParams
}: {
  searchParams?: Promise<{ project_id?: string }>;
}) {
  const params = (await searchParams) || {};
  const organizations = await getOrganizationsAndProjects();
  const allProjects = organizations.flatMap((org) => org.projects || []);
  const projectId = params.project_id || allProjects[0]?.id || "";
  const keys = await getApiKeys(projectId || null);
  const cookieStore = await cookies();
  const oneTimeKey = cookieStore.get("new_api_key")?.value;
  if (oneTimeKey) {
    cookieStore.delete("new_api_key");
  }

  return (
    <section>
      <h1>API Keys</h1>
      <p>Create/revoke project API keys. Key values are shown once on creation.</p>

      {oneTimeKey ? (
        <p style={{ background: "#f6ffed", padding: 10, border: "1px solid #b7eb8f" }}>
          New key (copy now, it will not be shown again): <code>{oneTimeKey}</code>
        </p>
      ) : null}

      <form action={createApiKeyAction} style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 16 }}>
        <select name="project_id" defaultValue={projectId}>
          {allProjects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
        </select>
        <button type="submit">Create key</button>
      </form>

      <table>
        <thead>
          <tr>
            <th>Prefix</th>
            <th>Status</th>
            <th>Created</th>
            <th>Last Used</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {keys.map((item) => (
            <tr key={item.id}>
              <td>{item.key_prefix}</td>
              <td>{item.revoked_at || item.disabled ? "revoked" : "active"}</td>
              <td>{new Date(item.created_at).toLocaleString()}</td>
              <td>{item.last_used_at ? new Date(item.last_used_at).toLocaleString() : "-"}</td>
              <td>
                <form action={revokeApiKeyAction}>
                  <input type="hidden" name="id" value={item.id} />
                  <input type="hidden" name="project_id" value={projectId} />
                  <button type="submit" disabled={Boolean(item.revoked_at || item.disabled)}>
                    Revoke
                  </button>
                </form>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
