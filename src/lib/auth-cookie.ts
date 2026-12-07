import "server-only";
import { cookies } from "next/headers";
import { SESSION_COOKIE, signSession, type SessionPayload } from "./session";

/** Pose le cookie de session (httpOnly, 12 h). Secure en production derrière HTTPS. */
export async function setSessionCookie(p: SessionPayload) {
  const token = await signSession(p);
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIES !== "1",
    path: "/",
    maxAge: 60 * 60 * 12,
  });
}
