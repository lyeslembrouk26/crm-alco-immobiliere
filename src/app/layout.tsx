import type { Metadata, Viewport } from "next";
import "@fontsource-variable/montserrat";
import "@fontsource-variable/eb-garamond";
import "@fontsource-variable/jetbrains-mono";
import "@fontsource/tajawal/arabic-500.css";
import "@fontsource/tajawal/arabic-700.css";
import "./globals.css";
import { getSettings } from "@/lib/settings";

export async function generateMetadata(): Promise<Metadata> {
  const name = await getSettings().then((s) => s.company.name).catch(() => "CRM");
  return {
    title: { default: `CRM — ${name}`, template: `%s · ${name}` }, description: "CRM de promotion immobilière",
    appleWebApp: { capable: true, title: "CRM", statusBarStyle: "black-translucent" },
    robots: { index: false, follow: false },
  };
}

export const viewport: Viewport = { themeColor: "#0d3a35" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" suppressHydrationWarning>
      <body className="antialiased">{children}</body>
    </html>
  );
}
