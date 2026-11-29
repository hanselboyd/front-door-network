import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { authorized, sameOriginMutation } from "@/lib/admin-auth";
import { db } from "@/lib/db";
export const runtime = "nodejs";
const reply = (error:string,status:number) => NextResponse.json({error},{status,headers:{"Cache-Control":"no-store"}});
export async function POST(req:Request) {
  if (!sameOriginMutation(req) || !(await authorized(req))) return reply("Unauthorized",401);
  const libraryId=process.env.BUNNY_STREAM_LIBRARY_ID, apiKey=process.env.BUNNY_STREAM_API_KEY;
  if (!libraryId || !apiKey) return reply("Bunny is not configured.",503);
  let data;
  try { data=await req.json(); } catch { return reply("Invalid request.",400); }
  const guid=String(data?.guid||""), title=String(data?.title||"").trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(guid)||!title) return reply("Select a matching video record.",400);
  const published=await db.film.findFirst({where:{bunnyVideoId:guid,status:"PUBLISHED"},select:{id:true}});
  if (published) return reply("Published video cannot be overwritten.",409);
  const res=await fetch("https://video.bunnycdn.com/library/"+libraryId+"/videos/"+guid,{headers:{AccessKey:apiKey,Accept:"application/json"},cache:"no-store"});
  if (!res.ok) return reply("Unable to verify Bunny video record.",502);
  const v=await res.json();
  if (String(v.title||"").trim().toLowerCase()!==title.toLowerCase()) return reply("The selected Bunny video title does not match.",409);
  if (![0,5,8].includes(Number(v.status)) || Number(v.length||0)>0 || Number(v.encodeProgress||0)>0) return reply("Bunny reports status "+v.status+"; this record is not empty or failed. Refresh the catalog before retrying.",409);
  const expirationTime=Math.floor(Date.now()/1000)+86400;
  const signature=createHash("sha256").update(libraryId+apiKey+expirationTime+guid).digest("hex");
  return NextResponse.json({libraryId,videoId:guid,expirationTime,signature},{headers:{"Cache-Control":"no-store"}});
}
