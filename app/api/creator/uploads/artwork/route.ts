import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { sameOriginMutation } from "@/lib/admin-auth";
import { getOwnedUpload,uploadContext } from "@/lib/creator-upload";
import { artworkMime,readArtwork } from "@/lib/film-artwork";
export const runtime="nodejs";
export async function POST(req:Request){
  const reply=(data:object,status=200)=>NextResponse.json(data,{status,headers:{"Cache-Control":"no-store"}});
  if(!sameOriginMutation(req))return reply({error:"Forbidden"},403);
  const ctx=await uploadContext();
  if(!ctx)return reply({error:"Unauthorized"},403);
  const url=new URL(req.url), id=url.searchParams.get("id")||"", kind=url.searchParams.get("kind");
  if(!["poster","landscape"].includes(kind||""))return reply({error:"Invalid artwork type."},400);
  const row=await getOwnedUpload(id,ctx.account.id);
  if(!row)return reply({error:"Upload expired or unavailable."},404);
  if(kind==="poster"?row.posterId:row.landscapeId)return reply({error:"Artwork already uploaded."},409);
  let bytes:Uint8Array;
  try{bytes=await readArtwork(req);}catch{return reply({error:"Artwork must be under 5 MB."},400);}
  const mimeType=artworkMime(bytes);
  if(!mimeType)return reply({error:"Choose a JPG, PNG or WebP image."},415);
  const assetId=createHash("sha256").update(bytes).digest("hex");
  const saved=await db.$transaction(async tx=>{
    const changed=await tx.creatorUpload.updateMany({where:{id,accountId:ctx.account.id,consumedAt:null,expiresAt:{gt:new Date()},...(kind==="poster"?{posterId:null}:{landscapeId:null})},data:kind==="poster"?{posterId:assetId}:{landscapeId:assetId}});
    if(changed.count!==1)return false;
    await tx.filmArtwork.upsert({where:{id:assetId},create:{id:assetId,mimeType,bytes:Uint8Array.from(bytes)},update:{}});
    return true;
  });
  return saved?reply({success:true},201):reply({error:"Upload is no longer available."},409);
}
