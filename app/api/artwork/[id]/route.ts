import { db } from "@/lib/db";
import { authorized } from "@/lib/admin-auth";
export const dynamic = "force-dynamic";
export async function GET(req: Request, context: {params:Promise<{id:string}>}) {
  const {id} = await context.params;
  const missing = () => new Response(null,{status:404,headers:{"Cache-Control":"no-store"}});
  if (!/^[a-f0-9]{64}$/.test(id)) return missing();
  const origin = process.env.ADMIN_CANONICAL_ORIGIN || "https://frontdoormedia.org";
  const url = new URL("/api/artwork/"+id,origin).href;
  const published = await db.film.findFirst({where:{status:"PUBLISHED",OR:[{posterUrl:url},{landscapeUrl:url}]},select:{id:true}});
  if (!published && !(await authorized(req))) return missing();
  const asset = await db.filmArtwork.findUnique({where:{id}});
  if (!asset || !["image/jpeg","image/png","image/webp"].includes(asset.mimeType)) return missing();
  return new Response(Uint8Array.from(asset.bytes),{headers:{"Content-Type":asset.mimeType,"Content-Length":String(asset.bytes.length),"X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; sandbox","Cache-Control":published?"public, max-age=300":"private, no-store"}});
}
