import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ["pg", "exceljs", "nodemailer", "bcryptjs"],
  experimental: {
    // Aligné sur la limite des requêtes traversant proxy.ts (10 Mo par défaut avec Next.js 16)
    serverActions: {
      bodySizeLimit: "10mb",
      // Démo en ligne (GitHub Codespaces) : l'adresse publique diffère de l'hôte interne
      allowedOrigins: [...(process.env.CODESPACES ? ["*.app.github.dev", "localhost:3000"] : []), ...(process.env.ALLOWED_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean)],
    },
  },
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
};

export default nextConfig;
