export const MAX_ARTWORK_BYTES = 5 * 1024 * 1024;
export function artworkMime(bytes: Uint8Array): string | null {
  const b = Buffer.from(bytes);
  if (b.length >= 12 && b.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])) && b.toString("ascii",12,16) === "IHDR") return "image/png";
  if (b.length >= 4 && b[0] === 255 && b[1] === 216 && b[2] === 255 && b[b.length-2] === 255 && b[b.length-1] === 217) return "image/jpeg";
  if (b.length >= 16 && b.toString("ascii",0,4) === "RIFF" && b.toString("ascii",8,12) === "WEBP" && ["VP8 ","VP8L","VP8X"].includes(b.toString("ascii",12,16))) return "image/webp";
  return null;
}
export async function readArtwork(req: Request): Promise<Uint8Array> {
  const length = Number(req.headers.get("content-length") || 0);
  if (length > MAX_ARTWORK_BYTES) throw new Error("Artwork exceeds 5 MB.");
  if (!req.body) throw new Error("Choose an image first.");
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = []; let size = 0;
  try {
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_ARTWORK_BYTES) { await reader.cancel(); throw new Error("Artwork exceeds 5 MB."); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  return Uint8Array.from(Buffer.concat(chunks));
}
