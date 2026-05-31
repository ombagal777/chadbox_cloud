import { getOrganizationsAndProjects, getRecentExecutions } from "@/lib/data";

export default async function ExecutionsPage({
  searchParams
}: {
  searchParams?: Promise<{ project_id?: string }>;
}) {
  const params = (await searchParams) || {};
  const organizations = await getOrganizationsAndProjects();
  const allProjects = organizations.flatMap((org) => org.projects || []);
  const projectId = params.project_id || allProjects[0]?.id || "";
  const executions = await getRecentExecutions(projectId || null);

  return (
    <section>
      <h1>Execution history</h1>
      <p>Execution metadata is persisted by the async worker, with large logs stored in S3-compatible storage.</p>
      <table>
        <thead>
          <tr>
            <th>Execution</th>
            <th>Language</th>
            <th>Status</th>
            <th>Duration</th>
            <th>Logs</th>
            <th>Created</th>
          </tr>
        </thead>
        <tbody>
          {executions.map((item) => (
            <tr key={item.id}>
              <td>{item.id}</td>
              <td>
                {item.language} {item.version}
              </td>
              <td>{item.success ? "success" : `error (${item.status_code})`}</td>
              <td>{item.duration_ms ?? "-"} ms</td>
              <td>
                {item.stdout_log_url ? (
                  <a href={item.stdout_log_url} target="_blank" rel="noreferrer">
                    stdout
                  </a>
                ) : (
                  "-"
                )}
                {" "}
                {item.stderr_log_url ? (
                  <a href={item.stderr_log_url} target="_blank" rel="noreferrer">
                    stderr
                  </a>
                ) : (
                  ""
                )}
              </td>
              <td>{new Date(item.created_at).toLocaleString()}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
