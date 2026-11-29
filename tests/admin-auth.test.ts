import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { db } from "../lib/db";
import { createEmailChallenge } from "../lib/admin-email";
import { authorized, tokenHash, validEnrollment, sameOriginMutation, redeemEnrollment, revokeSession, redeemEmailChallenge, ADMIN_COOKIE } from "../lib/admin-auth";

test("legacy auth and native mode fail closed without session", async () => {
  const vars = ["ADMIN_TRUSTED_DEVICE_ENABLED","ADMIN_DEVICE_ENROLLMENT_HASH","ADMIN_DEVICE_ENROLLMENT_EXPIRES_AT","ADMIN_API_KEY"] as const;
  const saved = Object.fromEntries(vars.map(k => [k, process.env[k]]));
  try {
    for (const k of vars) delete process.env[k];
    process.env.ADMIN_API_KEY = "synthetic-key";
    const req = (key?: string) => new Request("https://frontdoormedia.org/api/admin/films", { headers: key ? { "x-admin-key": key } : {} });
    assert.equal(await authorized(req()), false);
    assert.equal(await authorized(req("wrong")), false);
    assert.equal(await authorized(req("synthetic-key")), true);
    process.env.ADMIN_TRUSTED_DEVICE_ENABLED = "true";
    assert.equal(await authorized(req("synthetic-key")), false);
    assert.equal(await authorized(req()), false);
  } finally { for (const k of vars) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; } }
});

test("activation requires correct high entropy token and unexpired deadline", () => {
  const token = randomBytes(32).toString("base64url"), hash = tokenHash(token);
  const now = Date.now(), good = new Date(now + 60000).toISOString();
  assert.equal(validEnrollment(token, hash, good, now), true);
  assert.equal(validEnrollment(randomBytes(32).toString("base64url"), hash, good, now), false);
  assert.equal(validEnrollment(token, hash, new Date(now - 1).toISOString(), now), false);
  assert.equal(validEnrollment(token, hash, "invalid", now), false);
  assert.equal(validEnrollment(token, "", good, now), false);
});
test("mutations require canonical origin", () => {
  const origin = "https://frontdoormedia.org";
  const req = (method: string, header?: string) => new Request(origin + "/api/admin/films", { method, headers: header ? { origin: header } : {} });
  assert.equal(sameOriginMutation(req("GET")), true);
  for (const method of ["POST","PUT","PATCH","DELETE"]) {
    assert.equal(sameOriginMutation(req(method, origin)), true);
    assert.equal(sameOriginMutation(req(method, "https://other.example")), false);
    assert.equal(sameOriginMutation(req(method)), false);
  }
});

test("PostgreSQL enrollment is single-use, session works, expiry and revocation deny access", async () => {
  const token = randomBytes(32).toString("base64url"), hash = tokenHash(token);
  const vars = ["ADMIN_TRUSTED_DEVICE_ENABLED","ADMIN_DEVICE_ENROLLMENT_HASH","ADMIN_DEVICE_ENROLLMENT_EXPIRES_AT"] as const;
  const saved = Object.fromEntries(vars.map(k => [k, process.env[k]]));
  const sessions: string[] = [];
  try {
    process.env.ADMIN_TRUSTED_DEVICE_ENABLED = "true";
    process.env.ADMIN_DEVICE_ENROLLMENT_HASH = hash;
    process.env.ADMIN_DEVICE_ENROLLMENT_EXPIRES_AT = new Date(Date.now() + 60000).toISOString();
    const attempts = await Promise.all([redeemEnrollment(token), redeemEnrollment(token)]);
    const grants = attempts.filter(x => x !== null);
    assert.equal(grants.length, 1);
    const grant = grants[0]!;
    sessions.push(tokenHash(grant.session));
    assert.equal(await redeemEnrollment(token), null);
    const request = new Request("https://frontdoormedia.org/api/admin/films", { headers: { cookie: ADMIN_COOKIE + "=" + grant.session } });
    assert.equal(await authorized(request), true);
    await db.adminDeviceSession.update({ where: { tokenHash: tokenHash(grant.session) }, data: { expiresAt: new Date(Date.now()-1000) } });
    assert.equal(await authorized(request), false);
    await db.adminDeviceSession.update({ where: { tokenHash: tokenHash(grant.session) }, data: { expiresAt: new Date(Date.now()+60000) } });
    await revokeSession(request);
    assert.equal(await authorized(request), false);
  } finally {
    await db.adminDeviceSession.deleteMany({ where: { tokenHash: { in: sessions } } });
    await db.adminDeviceEnrollment.deleteMany({ where: { tokenHash: hash } });
    for (const k of vars) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
    await db.$disconnect();
  }
});

test("email challenge rate limit, one-use grant, expiry", async () => {
  const now = new Date();
  const hashes: string[] = [];
  const sessions: string[] = [];
  try {
    const attempts = await Promise.all([createEmailChallenge(now), createEmailChallenge(now)]);
    const tokens = attempts.filter((x): x is string => x !== null);
    assert.equal(tokens.length, 1);
    const token = tokens[0], hash = tokenHash(token); hashes.push(hash);
    assert.equal(await createEmailChallenge(now), null);
    const grants = await Promise.all([redeemEmailChallenge(token), redeemEmailChallenge(token)]);
    const successful = grants.filter(x => x !== null);
    assert.equal(successful.length, 1);
    const grant = successful[0]!; sessions.push(tokenHash(grant.session));
    assert.equal(await redeemEmailChallenge(token), null);
    const old = randomBytes(32).toString("base64url"), oldHash = tokenHash(old); hashes.push(oldHash);
    await db.adminEmailChallenge.create({ data: { tokenHash: oldHash, expiresAt: new Date(Date.now()-1000) } });
    assert.equal(await redeemEmailChallenge(old), null);
  } finally {
    await db.adminDeviceSession.deleteMany({ where: { tokenHash: { in: sessions } } });
    await db.adminEmailChallenge.deleteMany({ where: { tokenHash: { in: hashes } } });
    await db.$disconnect();
  }
});
