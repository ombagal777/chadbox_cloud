import { redirect } from "next/navigation";
import { getAdminOverview, reviewLimitRequest, updateProjectControls } from "@/lib/data";
import { getSession } from "@/lib/session";

async function requireAdmin() {
  const session = await getSession();
  if (!session) {
    redirect("/login");
  }
  if (session.role !== "admin") {
    redirect("/dashboard");
  }
}

async function reviewRequestAction(formData: FormData) {
  "use server";
  await requireAdmin();
  await reviewLimitRequest(
    String(formData.get("id") || ""),
    String(formData.get("status") || "denied") === "approved" ? "approved" : "denied",
    String(formData.get("admin_note") || "")
  );
  redirect("/admin");
}

async function updateProjectAction(formData: FormData) {
  "use server";
  await requireAdmin();
  await updateProjectControls({
    projectId: String(formData.get("project_id") || ""),
    maxApiKeys: Number(formData.get("max_api_keys") || 5),
    disabled: String(formData.get("disabled") || "") === "on"
  });
  redirect("/admin");
}

export default async function AdminPage() {
  await requireAdmin();
  const overview = await getAdminOverview();

  return (
    <section>
      <h1>Admin dashboard</h1>
      <p>Manage users/orgs/projects, review custom tier requests, and set project overrides (including max API keys).</p>

      <h2>Users</h2>
      <ul>
        {overview.users.map((user) => (
          <li key={user.id}>
            {user.email} ({user.role})
          </li>
        ))}
      </ul>

      <h2>Organizations</h2>
      <ul>
        {overview.organizations.map((org) => (
          <li key={org.id}>{org.name}</li>
        ))}
      </ul>

      <h2>Project controls</h2>
      {overview.projects.map((project) => (
        <form key={project.id} action={updateProjectAction} style={{ display: "flex", gap: 8, marginBottom: 8 }}>
          <input type="hidden" name="project_id" value={project.id} />
          <span style={{ minWidth: 220 }}>{project.name}</span>
          <input type="number" name="max_api_keys" min={1} defaultValue={project.max_api_keys} />
          <label>
            Disabled
            <input type="checkbox" name="disabled" defaultChecked={project.disabled} />
          </label>
          <button type="submit">Save</button>
        </form>
      ))}

      <h2>Limit increase requests</h2>
      {overview.requests.map((request) => (
        <form key={request.id} action={reviewRequestAction} style={{ border: "1px solid #ddd", padding: 10, marginBottom: 10 }}>
          <input type="hidden" name="id" value={request.id} />
          <p>
            <strong>{request.requested_by_email}</strong> requested {request.requested_rpm} RPM / {request.requested_concurrency} concurrency
          </p>
          <p>{request.use_case}</p>
          <input name="admin_note" placeholder="Admin note" defaultValue="" />
          <button type="submit" name="status" value="approved">
            Approve
          </button>
          <button type="submit" name="status" value="denied">
            Deny
          </button>
          <p>Current: {request.status}</p>
        </form>
      ))}
    </section>
  );
}
