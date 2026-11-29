import { test } from "node:test";
import assert from "node:assert/strict";
import { artworkMime, readArtwork, MAX_ARTWORK_BYTES } from "../lib/film-artwork";
test("artwork type allowlist rejects SVG and HTML", () => {
  assert.equal(artworkMime(Buffer.from("<svg onload='alert(1)'/>")),null);
  assert.equal(artworkMime(Buffer.from("<html>bad</html>")),null);
  assert.equal(artworkMime(Buffer.from([255,216,255,224,255,217])),"image/jpeg");
  assert.equal(artworkMime(Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10,0,0,0,13]),Buffer.from("IHDR")])),"image/png");
  assert.equal(artworkMime(Buffer.from("RIFF0000WEBPVP8X")),"image/webp");
});
test("artwork reader enforces actual stream size, not just claimed size", async () => {
  const request = new Request("https://example.com",{method:"POST",body:new Uint8Array(MAX_ARTWORK_BYTES+1)});
  await assert.rejects(readArtwork(request), /5 MB/);
});
