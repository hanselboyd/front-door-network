import { db } from "@/lib/db";
import { authorized } from "@/lib/admin-auth";
import { reviewConfig,embedSignature } from "@/lib/creator-upload";
export const dynamic="force-dynamic";
export async function GET(req:Request,ctx:{params:Promise<{id:string}>}){
  if(!(await authorized(req)))return new Response(null,{status:404,headers:{"Cache-Control":"no-store"}});
  const config=reviewConfig();
  if(!config)return new Response("Private review storage unavailable.",{status:503});
  const {id}=await ctx.params;
  const item=await db.submission.findUnique({where:{id},select:{reviewVideoId:true}});
  if(!item?.reviewVideoId)return new Response(null,{status:404});
  const expiry=Math.floor(Date.now()/1000)+14400;
  const url=new URL("https://iframe.mediadelivery.net/embed/"+config.libraryId+"/"+item.reviewVideoId);
  url.searchParams.set("token",embedSignature(config.tokenKey,item.reviewVideoId,expiry));
  url.searchParams.set("expires",String(expiry));
  return new Response(null,{status:302,headers:{Location:url.href,"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"}});
}
