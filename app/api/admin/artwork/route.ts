import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { authorized, sameOriginMutation } from "@/lib/admin-auth";
import { db } from "@/lib/db";
import { artworkMime, readArtwork } from "@/lib/film-artwork";
export const runtime = "nodejs";
export async function POST(req: Request) {
  if (!sameOriginMutation(req) || !(await authorized(req))) return NextResponse.json({error:"Unauthorized"}, {status:401});
  let bytes: Uint8Array;
  try { bytes = await readArtwork(req); } catch (e) { return NextResponse.json({error:e instanceof Error ? e.message : "Invalid artwork."}, {status:400}); }
  const mimeType = artworkMime(bytes);
  if (!mimeType) return NextResponse.json({error:"Choose a valid JPG, PNG or WebP image."}, {status:415});
  const id = createHash("sha256").update(bytes).digest("hex");
  await db.filmArtwork.upsert({where:{id}, create:{id,mimeType,bytes:Uint8Array.from(bytes)}, update:{}});
  const origin = process.env.ADMIN_CANONICAL_ORIGIN || "https://frontdoormedia.org";
  return NextResponse.json({url:new URL("/api/artwork/"+id,origin).href}, {status:201, headers:{"Cache-Control":"no-store"}});
}
