import { createHash } from "node:crypto";
import { db } from "@/lib/db";
import { getCreatorAccount } from "@/lib/creator-auth";
export function reviewConfig() {
  const libraryId=process.env.BUNNY_REVIEW_LIBRARY_ID, apiKey=process.env.BUNNY_REVIEW_API_KEY, tokenKey=process.env.BUNNY_REVIEW_TOKEN_KEY;
  if(process.env.BUNNY_REVIEW_SECURITY_VERIFIED!=="true" || !libraryId || !/^\d+$/.test(libraryId) || !apiKey || !tokenKey || !process.env.BUNNY_STREAM_LIBRARY_ID || libraryId===process.env.BUNNY_STREAM_LIBRARY_ID) return null;
  return {libraryId,apiKey,tokenKey};
}
export function pilotAllowed(accountId:string) {
  return (process.env.CREATOR_UPLOAD_ACCOUNT_IDS||"").split(",").map(v=>v.trim()).filter(Boolean).includes(accountId);
}
export async function uploadContext() {
  if(process.env.CREATOR_UPLOAD_ENABLED!=="true")return null;
  const config=reviewConfig();
  if(!config) return null;
  const account=await getCreatorAccount();
  if(!account || !pilotAllowed(account.id)) return null;
  return {account,config};
}
export function uploadSignature(libraryId:string, apiKey:string, expires:number, guid:string) {
  return createHash("sha256").update(libraryId+apiKey+expires+guid).digest("hex");
}
export function embedSignature(tokenKey:string,guid:string,expires:number) {
  return createHash("sha256").update(tokenKey+guid+expires).digest("hex");
}
export function validGuid(guid:unknown): guid is string {
  return typeof guid==="string" && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(guid);
}
export async function reserveUpload(accountId:string,title:string) {
  return db.$transaction(async tx=>{
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(724831)`;
    const since=new Date(Date.now()-86400000);
    const [own,total]=await Promise.all([tx.creatorUpload.count({where:{accountId,createdAt:{gte:since}}}),tx.creatorUpload.count({where:{createdAt:{gte:since}}})]);
    if(own>=3 || total>=10) return null;
    return tx.creatorUpload.create({data:{accountId,title,expiresAt:new Date(Date.now()+7200000)}});
  });
}
export async function getOwnedUpload(id:string,accountId:string) {
  return db.creatorUpload.findFirst({where:{id,accountId,consumedAt:null,expiresAt:{gt:new Date()}}});
}
