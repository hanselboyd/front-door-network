import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";

export const ADMIN_COOKIE = "__Host-frontdoor_admin";
export const SESSION_SECONDS = 30 * 24 * 60 * 60;
export function accessConfigured() {
  return process.env.ADMIN_TRUSTED_DEVICE_ENABLED === "true" ||
    Boolean(process.env.ADMIN_DEVICE_ENROLLMENT_HASH || process.env.ADMIN_DEVICE_ENROLLMENT_EXPIRES_AT);
}
export function tokenHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}
export function tokenMatches(token: string, expected: string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token) || !/^[a-f0-9]{64}$/.test(expected)) return false;
  return timingSafeEqual(Buffer.from(tokenHash(token), "hex"), Buffer.from(expected, "hex"));
}
export function validEnrollment(token: string, expected: string, expiry: string, now = Date.now()) {
  const deadline = Date.parse(expiry);
  return Number.isFinite(deadline) && deadline > now && tokenMatches(token, expected);
}
export function sameOriginMutation(req: Request) {
  const origin = process.env.ADMIN_CANONICAL_ORIGIN || "https://frontdoormedia.org";
  return ["GET", "HEAD"].includes(req.method) || req.headers.get("origin") === origin;
}
function requestToken(req: Request) {
  const token = req.headers.get("cookie")?.split(";").map(s => s.trim()).find(s => s.startsWith(ADMIN_COOKIE + "="))?.slice(ADMIN_COOKIE.length + 1);
  return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
}
export async function authorized(req: Request): Promise<boolean> {
  const token = requestToken(req);
  if (token) {
    if (!sameOriginMutation(req)) return false;
    const session = await db.adminDeviceSession.findUnique({ where: { tokenHash: tokenHash(token) } });
    if (session && session.expiresAt > new Date()) return true;
  }
  if (accessConfigured()) return false;
  const key = req.headers.get("x-admin-key"), secret = process.env.ADMIN_API_KEY;
  if (!key || !secret) return false;
  const a = Buffer.from(key), b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}
export async function redeemEnrollment(token: string) {
  const expected = process.env.ADMIN_DEVICE_ENROLLMENT_HASH || "";
  if (!accessConfigured() || !validEnrollment(token, expected, process.env.ADMIN_DEVICE_ENROLLMENT_EXPIRES_AT || "")) return null;
  const session = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_SECONDS * 1000);
  try {
    await db.$transaction([
      db.adminDeviceEnrollment.create({ data: { tokenHash: expected } }),
      db.adminDeviceSession.create({ data: { tokenHash: tokenHash(session), expiresAt } }),
    ]);
    return { session, expiresAt };
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") return null;
    throw error;
  }
}
export async function revokeSession(req: Request) {
  const token = requestToken(req);
  if (token) await db.adminDeviceSession.deleteMany({ where: { tokenHash: tokenHash(token) } });
}

export async function hasTrustedSession(req: Request) {
  const token = requestToken(req);
  if (!token) return false;
  const session = await db.adminDeviceSession.findUnique({ where: { tokenHash: tokenHash(token) } });
  return Boolean(session && session.expiresAt > new Date());
}
export async function redeemEmailChallenge(token: string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const hash = tokenHash(token), now = new Date(), session = randomBytes(32).toString("base64url");
  const expiresAt = new Date(now.getTime() + SESSION_SECONDS * 1000);
  return db.$transaction(async tx => {
    const result = await tx.adminEmailChallenge.updateMany({ where: { tokenHash: hash, usedAt: null, expiresAt: { gt: now } }, data: { usedAt: now } });
    if (result.count !== 1) return null;
    await tx.adminDeviceSession.create({ data: { tokenHash: tokenHash(session), expiresAt } });
    return { session, expiresAt };
  });
}
