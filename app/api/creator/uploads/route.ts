import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { sameOriginMutation } from "@/lib/admin-auth";
import { uploadContext,reserveUpload,uploadSignature,validGuid } from "@/lib/creator-upload";
export const dynamic="force-dynamic";
export const runtime="nodejs";
const response=(data:object,status=200)=>NextResponse.json(data,{status,headers:{"Cache-Control":"no-store"}});
const Input=z.object({title:z.string().trim().min(1).max(180),email:z.string().email().max(200),video:z.boolean(),size:z.number().int().nonnegative().max(2*1024*1024*1024),rights:z.literal(true),aiNative:z.literal(true)});
export async function GET(){return response({enabled:Boolean(await uploadContext())});}
export async function POST(req:Request){
  if(!sameOriginMutation(req))return response({error:"Forbidden"},403);
  const ctx=await uploadContext();
  if(!ctx)return response({error:"Direct upload is not enabled for this account."},403);
  const parsed=Input.safeParse(await req.json().catch(()=>null));
  if(!parsed.success || (parsed.data.video && parsed.data.size===0))return response({error:"Check film details, file size and submission rights."},400);
  const d=parsed.data;
  if(d.email.trim().toLowerCase()!==ctx.account.email)return response({error:"Use the email address of your signed-in Creator Portal account."},400);
  const row=await reserveUpload(ctx.account.id,d.title);
  if(!row)return response({error:"Daily upload limit reached."},429);
  if(!d.video)return response({id:row.id},201);
  const {libraryId,apiKey}=ctx.config;
  const created=await fetch("https://video.bunnycdn.com/library/"+libraryId+"/videos",{method:"POST",headers:{AccessKey:apiKey,"Content-Type":"application/json"},body:JSON.stringify({title:d.title}),cache:"no-store"});
  if(!created.ok)return response({error:"Review storage could not create a video."},502);
  const body=await created.json();
  if(!validGuid(body.guid))return response({error:"Invalid review video record."},502);
  await db.creatorUpload.update({where:{id:row.id},data:{videoId:body.guid}});
  const expires=Math.floor(row.expiresAt.getTime()/1000);
  return response({id:row.id,video:{libraryId,videoId:body.guid,expirationTime:expires,signature:uploadSignature(libraryId,apiKey,expires,body.guid)}},201);
}
