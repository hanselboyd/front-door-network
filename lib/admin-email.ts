import { randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { tokenHash } from "@/lib/admin-auth";

const TTL = 15 * 60 * 1000;
const MIN_INTERVAL = 5 * 60 * 1000;
export function emailConfig() {
  const recipient = process.env.ADMIN_ACTIVATION_EMAIL?.trim();
  const sender = process.env.ADMIN_ACTIVATION_FROM?.trim();
  const apiKey = process.env.ADMIN_ACTIVATION_RESEND_KEY?.trim();
  const origin = process.env.ADMIN_CANONICAL_ORIGIN || "https://frontdoormedia.org";
  if (!recipient || !sender || !apiKey || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) return null;
  if (origin !== "https://frontdoormedia.org") return null;
  return { recipient, sender, apiKey, origin };
}
export async function createEmailChallenge(now = new Date()) {
  const token = randomBytes(32).toString("base64url");
  const hash = tokenHash(token);
  try {
    const created = await db.$transaction(async tx => {
      const recent = await tx.adminEmailChallenge.count({ where: { createdAt: { gt: new Date(now.getTime()-MIN_INTERVAL) } } });
      const daily = await tx.adminEmailChallenge.count({ where: { createdAt: { gt: new Date(now.getTime()-24*60*60*1000) } } });
      if (recent || daily >= 8) return false;
      await tx.adminEmailChallenge.create({ data: { tokenHash: hash, createdAt: now, expiresAt: new Date(now.getTime()+TTL) } });
      return true;
    }, { isolationLevel: "Serializable" });
    return created ? token : null;
  } catch (e) {
    if (typeof e === "object" && e !== null && "code" in e && e.code === "P2034") return null;
    throw e;
  }
}
export async function sendActivationEmail() {
  const config = emailConfig();
  if (!config) return "unavailable";
  const token = await createEmailChallenge();
  if (!token) return "limited";
  const link = config.origin + "/admin/activate#token=" + token;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST", headers: { Authorization: "Bearer " + config.apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({ from: config.sender, to: [config.recipient], subject: "Front Door | Trust this device",
        text: "Use this private link on your own device to sign in to Front Door: " + link + "\n\nExpires in 15 minutes, single use. If you did not request this email, ignore it. Do not forward it.",
        html: '<p>Use this private link on your own device to sign in to Front Door.</p><p><a href="' + link + '">Trust this device</a></p><p>Expires in 15 minutes, single use. If you did not request this email, ignore it. Do not forward it.</p>' }),
      cache: "no-store", signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return "failed";
    return "sent";
  } catch { return "failed"; }
}
