import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { sameOriginMutation } from "@/lib/admin-auth";
export const dynamic = "force-dynamic";
const cookieName = "__Host-frontdoor_viewer";
const reply = (data:object,status=200) => NextResponse.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
function viewerToken(req:Request) {
  const v=req.headers.get("cookie")?.split(";").map(s=>s.trim()).find(s=>s.startsWith(cookieName+"="))?.slice(cookieName.length+1);
  return v && /^[A-Za-z0-9_-]{43}$/.test(v) ? v : null;
}
function hash(token:string) {return createHash("sha256").update(token).digest("hex");}
type Context={params:Promise<{slug:string}>};
async function liveFilm(ctx:Context) {
  const {slug}=await ctx.params;
  return db.film.findFirst({where:{slug,status:"PUBLISHED",rokuEnabled:true},select:{id:true}});
}
export async function GET(req:Request,ctx:Context) {
  const film=await liveFilm(ctx);
  if(!film)return reply({error:"Film unavailable."},404);
  const token=viewerToken(req);
  const liked=token?Boolean(await db.filmLike.findUnique({where:{filmId_viewerHash:{filmId:film.id,viewerHash:hash(token)}},select:{filmId:true}})):false;
  const res=reply({liked});
  if(!token)res.cookies.set(cookieName,randomBytes(32).toString("base64url"),{httpOnly:true,secure:true,sameSite:"strict",path:"/",maxAge:365*86400});
  return res;
}
export async function PUT(req:Request,ctx:Context) {
  if(!sameOriginMutation(req))return reply({error:"Forbidden."},403);
  const token=viewerToken(req);
  if(!token)return reply({error:"Enable cookies and reload the film."},409);
  const data=await req.json().catch(()=>null);
  if(typeof data?.liked!=="boolean")return reply({error:"Invalid feedback."},400);
  const film=await liveFilm(ctx);
  if(!film)return reply({error:"Film unavailable."},404);
  const viewerHash=hash(token);
  if(data.liked)await db.filmLike.createMany({data:[{filmId:film.id,viewerHash}],skipDuplicates:true});
  else await db.filmLike.deleteMany({where:{filmId:film.id,viewerHash}});
  return reply({liked:data.liked});
}
