import { test } from "node:test";
import assert from "node:assert/strict";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { accessConfig, authorized, sameOriginMutation, verifyAccessToken } from "../lib/admin-auth";

test("legacy mode protects endpoints; partial Access config fails closed", async () => {
  const vars = ["CF_ADMIN_TEAM_DOMAIN", "CF_ADMIN_AUD", "CF_ADMIN_EMAIL", "CF_ADMIN_ORIGIN", "ADMIN_API_KEY"] as const;
  const saved = Object.fromEntries(vars.map(k => [k, process.env[k]]));
  try {
    for (const k of vars) delete process.env[k];
    process.env.ADMIN_API_KEY = "synthetic-test-only";
    const req = (key?: string) => new Request("https://frontdoormedia.org/api/admin/films", { headers: key ? { "x-admin-key": key } : {} });
    assert.equal(await authorized(req()), false);
    assert.equal(await authorized(req("wrong")), false);
    assert.equal(await authorized(req("synthetic-test-only")), true);
    process.env.CF_ADMIN_TEAM_DOMAIN = "test.cloudflareaccess.com";
    assert.equal(accessConfig(), null);
    assert.equal(await authorized(req("synthetic-test-only")), false);
    process.env.CF_ADMIN_AUD = "test-audience";
    process.env.CF_ADMIN_EMAIL = "owner@example.test";
    assert.ok(accessConfig());
    assert.equal(await authorized(req("synthetic-test-only")), false);
    assert.equal(await authorized(req()), false);
  } finally {
    for (const k of vars) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  }
});

test("browser mutations require the canonical origin", () => {
  const origin = "https://frontdoormedia.org";
  const req = (method: string, header?: string) => new Request(origin + "/api/admin/films", { method, headers: header ? { origin: header } : {} });
  assert.equal(sameOriginMutation(req("GET"), origin), true);
  for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
    assert.equal(sameOriginMutation(req(method, origin), origin), true);
    assert.equal(sameOriginMutation(req(method, "https://other.example"), origin), false);
    assert.equal(sameOriginMutation(req(method), origin), false);
  }
});

test("only valid signed application JWT for the configured founder is accepted", async () => {
  const { publicKey, privateKey } = await generateKeyPair("RS256", { extractable: true });
  const jwk = await exportJWK(publicKey);
  const keys = createLocalJWKSet({ keys: [{ ...jwk, kid: "test", alg: "RS256" }] });
  const config = { issuer: "https://test.cloudflareaccess.com", audience: "test-aud", email: "owner@example.test", origin: "https://frontdoormedia.org" };
  const sign = async (options: { email?: string; audience?: string; issuer?: string; expiration?: string; type?: string } = {}) =>
    new SignJWT({ email: options.email ?? config.email, type: options.type ?? "app" })
      .setProtectedHeader({ alg: "RS256", kid: "test" })
      .setIssuer(options.issuer ?? config.issuer).setAudience(options.audience ?? config.audience)
      .setSubject("synthetic-user").setIssuedAt().setExpirationTime(options.expiration ?? "1h").sign(privateKey);
  assert.equal(await verifyAccessToken(await sign(), config, keys), true);
  for (const options of [{ email: "other@example.test" }, { audience: "other" }, { issuer: "https://other.cloudflareaccess.com" }, { expiration: "-1h" }, { type: "other" }]) {
    assert.equal(await verifyAccessToken(await sign(options), config, keys), false);
  }
  const token = await sign();
  const parts = token.split(".");
  parts[2] = (parts[2][0] === "A" ? "B" : "A") + parts[2].slice(1);
  assert.equal(await verifyAccessToken(parts.join("."), config, keys), false);
  assert.equal(await verifyAccessToken("invalid", config, keys), false);
});
