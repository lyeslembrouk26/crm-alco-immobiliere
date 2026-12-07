import { NextResponse } from "next/server";
import { SESSION_COOKIE } from "@/lib/session";

/**
 * Purge le cookie de session puis renvoie vers la connexion.
 * Redirection RELATIVE : derrière le proxy HTTPS (Caddy), une URL absolue construite côté serveur
 * pointerait vers l'adresse interne du conteneur au lieu de l'adresse publique du CRM.
 */
export function GET() {
  const res = new NextResponse(null, { status: 307, headers: { Location: "/login" } });
  res.cookies.delete(SESSION_COOKIE);
  return res;
}
