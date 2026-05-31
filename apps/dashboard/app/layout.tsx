import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Chadbox Cloud Dashboard",
  description: "Developer and admin dashboard for Chadbox Cloud"
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "Inter, Arial, sans-serif", margin: 0, padding: 0 }}>{children}</body>
    </html>
  );
}
