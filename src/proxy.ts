import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySession } from "@/lib/session";

const PUBLIC = ["/api/public", "/api/brand", "/api/cron", "/api/health", "/logout", "/manifest.webmanifest"];

/** Redirections construites sur req.url : Next.js les rend relatives (« Location: /login »), donc correctes derrière Caddy */
export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLIC.some((p) => pathname.startsWith(p))) return NextResponse.next();
  const session = await verifySession(req.cookies.get(SESSION_COOKIE)?.value);
  const isLogin = pathname.startsWith("/login");
  if (!session && !isLogin) return NextResponse.redirect(new URL("/login", req.url));
  if (session && isLogin) return NextResponse.redirect(new URL("/", req.url));
  if (session?.mcp && !pathname.startsWith("/compte") && !pathname.startsWith("/api/")) {
    return NextResponse.redirect(new URL("/compte?premiere=1", req.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|robots.txt|brand/|icon.png|apple-icon.png|.*\\.(?:png|jpg|jpeg|svg|ico|webp)$).*)"],
};
