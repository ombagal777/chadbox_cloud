import { redirect } from "next/navigation";
import { createLimitIncreaseRequest, getOrganizationsAndProjects } from "@/lib/data";
import { getSession } from "@/lib/session";

async function submitLimitRequestAction(formData: FormData) {
  "use server";

  const session = await getSession();
  if (!session) {
    redirect("/login");
  }

  await createLimitIncreaseRequest({
    projectId: String(formData.get("project_id") || ""),
    email: session.email,
    rpm: Number(formData.get("requested_rpm") || 0),
    concurrency: Number(formData.get("requested_concurrency") || 0),
    useCase: String(formData.get("use_case") || "")
  });

  redirect("/limit-request?submitted=1");
}

export default async function LimitRequestPage({
  searchParams
}: {
  searchParams?: Promise<{ submitted?: string }>;
}) {
  const params = (await searchParams) || {};
  const organizations = await getOrganizationsAndProjects();
  const allProjects = organizations.flatMap((org) => org.projects || []);

  return (
    <section>
      <h1>Limit increase request</h1>
      <p>Submit request for custom tier and higher limits.</p>
      {params.submitted ? <p style={{ color: "green" }}>Request submitted for admin review.</p> : null}
      <form action={submitLimitRequestAction} style={{ display: "grid", gap: 10, maxWidth: 540 }}>
        <label>
          Project
          <select name="project_id" required>
            {allProjects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Requested RPM
          <input type="number" name="requested_rpm" min={1} required />
        </label>
        <label>
          Requested concurrency
          <input type="number" name="requested_concurrency" min={1} required />
        </label>
        <label>
          Why do you need this?
          <textarea name="use_case" minLength={10} required />
        </label>
        <button type="submit">Submit request</button>
      </form>
    </section>
  );
}
