import { redirect } from "next/navigation";
import { getSession, setSession } from "@/lib/session";

async function loginAction(formData: FormData) {
  "use server";

  const email = String(formData.get("email") || "").trim().toLowerCase();
  const password = String(formData.get("password") || "");

  const expectedEmail = (process.env.DASHBOARD_DEFAULT_EMAIL || "admin@chadbox.dev").toLowerCase();
  const expectedPassword = process.env.DASHBOARD_DEFAULT_PASSWORD || "change-me";
  const adminEmails = (process.env.DASHBOARD_ADMIN_EMAILS || expectedEmail)
    .split(",")
    .map((item: string) => item.trim().toLowerCase())
    .filter(Boolean);

  if (email !== expectedEmail || password !== expectedPassword) {
    redirect("/login?error=invalid_credentials");
  }

  await setSession({
    email,
    role: adminEmails.includes(email) ? "admin" : "developer"
  });

  redirect("/dashboard");
}

export default async function LoginPage({
  searchParams
}: {
  searchParams?: Promise<{ error?: string }>;
}) {
  const session = await getSession();
  if (session) {
    redirect("/dashboard");
  }

  const params = (await searchParams) || {};

  return (
    <main style={{ maxWidth: 420, margin: "80px auto", padding: 16 }}>
      <h1>Sign in</h1>
      <p>Use email/password to access the developer dashboard.</p>
      {params.error ? <p style={{ color: "crimson" }}>Invalid credentials.</p> : null}
      <form action={loginAction} style={{ display: "grid", gap: 12 }}>
        <input name="email" type="email" placeholder="Email" required />
        <input name="password" type="password" placeholder="Password" required />
        <button type="submit">Sign in</button>
      </form>
    </main>
  );
}
