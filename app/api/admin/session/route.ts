import { NextResponse } from "next/server";
import { accessConfigured, hasTrustedSession, sameOriginMutation, redeemEnrollment, redeemEmailChallenge, revokeSession, ADMIN_COOKIE, SESSION_SECONDS } from "@/lib/admin-auth";
import { emailConfig } from "@/lib/admin-email";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store, private", "Referrer-Policy": "no-referrer" };
const cookie = { httpOnly: true, secure: true, sameSite: "strict" as const, path: "/" };
export async function GET(req: Request) {
  const configured = accessConfigured();
  const authenticated = await hasTrustedSession(req);
  return NextResponse.json({ configured, authenticated, emailAvailable: Boolean(emailConfig()) }, { status: configured && !authenticated ? 401 : 200, headers });
}
export async function POST(req: Request) {
  if (!sameOriginMutation(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 403, headers });
  const body = await req.json().catch(() => null);
  const token = typeof body?.token === "string" ? body.token : "";
  const grant = (emailConfig() ? await redeemEmailChallenge(token) : null) || await redeemEnrollment(token);
  if (!grant) return NextResponse.json({ error: "Activation link invalid, used or expired." }, { status: 401, headers });
  const response = NextResponse.json({ authenticated: true }, { headers });
  response.cookies.set(ADMIN_COOKIE, grant.session, { ...cookie, maxAge: SESSION_SECONDS });
  return response;
}
export async function DELETE(req: Request) {
  if (!sameOriginMutation(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 403, headers });
  await revokeSession(req);
  const response = NextResponse.json({ authenticated: false }, { headers });
  response.cookies.set(ADMIN_COOKIE, "", { ...cookie, maxAge: 0 });
  return response;
}
