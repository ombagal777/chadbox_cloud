import { getOrganizationsAndProjects, getUsagePlaceholder } from "@/lib/data";

export default async function UsagePage() {
  const organizations = await getOrganizationsAndProjects();
  const projectId = organizations[0]?.projects?.[0]?.id ?? null;
  const usage = await getUsagePlaceholder(projectId);

  return (
    <section>
      <h1>Usage & Monitoring</h1>
      <p>Initial aggregate placeholders are computed from persisted execution metadata.</p>
      <pre>{JSON.stringify(usage, null, 2)}</pre>
    </section>
  );
}
