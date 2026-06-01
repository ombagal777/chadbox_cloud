import { getOrganizationsAndProjects } from "@/lib/data";

export default async function OrganizationsPage() {
  const organizations = await getOrganizationsAndProjects();

  return (
    <section>
      <h1>Organizations & Projects</h1>
      {organizations.length === 0 ? (
        <p>No organizations found. Seed `organizations` and `projects` tables to populate this view.</p>
      ) : (
        organizations.map((org) => (
          <div key={org.id} style={{ border: "1px solid #ddd", borderRadius: 8, marginBottom: 16, padding: 12 }}>
            <h3>{org.name}</h3>
            <ul>
              {org.projects.map((project: { id: string; name: string; disabled: boolean; max_api_keys: number }) => (
                <li key={project.id}>
                  {project.name} {project.disabled ? "(disabled)" : ""} — max API keys: {project.max_api_keys}
                </li>
              ))}
            </ul>
          </div>
        ))
      )}
    </section>
  );
}
