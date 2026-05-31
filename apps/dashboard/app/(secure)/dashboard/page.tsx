import { getOrganizationsAndProjects, getUsagePlaceholder } from "@/lib/data";

export default async function DashboardPage() {
  const organizations = await getOrganizationsAndProjects();
  const firstProject = organizations[0]?.projects?.[0]?.id ?? null;
  const usage = await getUsagePlaceholder(firstProject);

  return (
    <section>
      <h1>Developer dashboard</h1>
      <p>Fast-path execution requests are handled by the API gateway. Persistence and logging run asynchronously.</p>
      <ul>
        <li>24h executions: {usage.totalExecutions24h}</li>
        <li>24h success rate: {usage.successRate24h}%</li>
        <li>24h p95 latency: {usage.p95LatencyMs24h} ms</li>
      </ul>
      <p>Use sidebar pages to manage organizations, API keys, execution history, and limit increase requests.</p>
    </section>
  );
}
