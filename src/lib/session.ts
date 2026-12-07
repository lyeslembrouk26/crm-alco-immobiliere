import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE = "crm_session";

const secret = () => {
  // Démo Vercel sans AUTH_SECRET : clé dérivée de l'URL de la base (secrète, connue du seul serveur)
  const dbUrl = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  const s = process.env.AUTH_SECRET || (process.env.VERCEL && dbUrl ? `crm-session:${dbUrl}` : undefined);
  if (!s && process.env.NODE_ENV === "production") throw new Error("AUTH_SECRET manquant : impossible de signer les sessions en production.");
  return new TextEncoder().encode(s || "dev-secret-change-me-dev-secret-change-me");
};

/** mcp = mot de passe provisoire à changer ; iat = date d'émission (révocation après changement de mot de passe) */
export type SessionPayload = { uid: number; role: string; name: string; mcp?: boolean; iat?: number };

export async function signSession(p: SessionPayload) {
  const { uid, role, name, mcp } = p;
  return new SignJWT({ uid, role, name, mcp }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("12h").sign(secret());
}
export async function verifySession(token?: string): Promise<SessionPayload | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    return payload as unknown as SessionPayload;
  } catch {
    return null;
  }
}
