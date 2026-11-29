import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";
import { timingSafeEqual } from "node:crypto";

type AccessConfig = { issuer: string; audience: string; email: string; origin: string };
export function accessConfigured() {
  return Boolean(process.env.CF_ADMIN_TEAM_DOMAIN || process.env.CF_ADMIN_AUD || process.env.CF_ADMIN_EMAIL);
}
export function accessConfig(): AccessConfig | null {
  const domain = (process.env.CF_ADMIN_TEAM_DOMAIN || "").trim().toLowerCase().replace(/^https:\/\//, "").replace(/\/$/, "");
  const audience = (process.env.CF_ADMIN_AUD || "").trim();
  const email = (process.env.CF_ADMIN_EMAIL || "").trim().toLowerCase();
  const origin = (process.env.CF_ADMIN_ORIGIN || "https://frontdoormedia.org").trim();
  if (!/^[a-z0-9-]+\.cloudflareaccess\.com$/.test(domain) || !audience || !email) return null;
  try { if (new URL(origin).origin !== origin || !origin.startsWith("https://")) return null; } catch { return null; }
  return { issuer: "https://" + domain, audience, email, origin };
}

let cached: { issuer: string; keys: ReturnType<typeof createRemoteJWKSet> } | undefined;
export async function verifyAccessToken(token: string, config: AccessConfig, keys: JWTVerifyGetKey) {
  try {
    const { payload } = await jwtVerify(token, keys, {
      issuer: config.issuer, audience: config.audience, algorithms: ["RS256"],
      requiredClaims: ["exp", "iat", "sub", "email"], clockTolerance: 5,
    });
    return payload.type === "app" && typeof payload.email === "string" &&
      payload.email.toLowerCase() === config.email && typeof payload.sub === "string" && payload.sub.length > 0;
  } catch { return false; }
}

export function sameOriginMutation(req: Request, origin: string) {
  return ["GET", "HEAD"].includes(req.method) || req.headers.get("origin") === origin;
}

export async function authorized(req: Request): Promise<boolean> {
  if (accessConfigured()) {
    const config = accessConfig();
    if (!config || !sameOriginMutation(req, config.origin)) return false;
    const token = req.headers.get("cf-access-jwt-assertion");
    if (!token || token.length > 16384) return false;
    if (!cached || cached.issuer !== config.issuer) {
      cached = { issuer: config.issuer, keys: createRemoteJWKSet(new URL(config.issuer + "/cdn-cgi/access/certs"), { timeoutDuration: 5000 }) };
    }
    return verifyAccessToken(token, config, cached.keys);
  }
  const key = req.headers.get("x-admin-key");
  const secret = process.env.ADMIN_API_KEY;
  if (!key || !secret) return false;
  const a = Buffer.from(key), b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}
