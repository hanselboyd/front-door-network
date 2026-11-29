import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { authorized, tokenHash, validEnrollment, sameOriginMutation } from "../lib/admin-auth";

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
