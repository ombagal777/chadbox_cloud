import Link from "next/link";
import { redirect } from "next/navigation";
import { clearSession, getSession } from "@/lib/session";

async function logoutAction() {
  "use server";
  await clearSession();
  redirect("/login");
}

export default async function SecureLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) {
    redirect("/login");
  }

  return (
    <div style={{ display: "grid", gridTemplateColumns: "260px 1fr", minHeight: "100vh" }}>
      <aside style={{ borderRight: "1px solid #ddd", padding: 16 }}>
        <h2>Chadbox Cloud</h2>
        <p style={{ marginTop: 0 }}>Signed in as {session.email}</p>
        <nav style={{ display: "grid", gap: 8 }}>
          <Link href="/dashboard">Overview</Link>
          <Link href="/usage">Usage</Link>
          <Link href="/organizations">Organizations & Projects</Link>
          <Link href="/api-keys">API Keys</Link>
          <Link href="/executions">Execution History</Link>
          <Link href="/limit-request">Limit Increase Request</Link>
          {session.role === "admin" ? <Link href="/admin">Admin</Link> : null}
        </nav>
        <form action={logoutAction} style={{ marginTop: 20 }}>
          <button type="submit">Sign out</button>
        </form>
      </aside>
      <main style={{ padding: 24 }}>{children}</main>
    </div>
  );
}
