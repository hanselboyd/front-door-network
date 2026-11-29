import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { sameOriginMutation } from "@/lib/admin-auth";
import { uploadContext,getOwnedUpload } from "@/lib/creator-upload";

export const dynamic = "force-dynamic";

const SubmissionInput = z.object({
  creatorName: z.string().min(2).max(120),
  email: z.string().email().max(200),
  filmTitle: z.string().min(1).max(180),
  synopsis: z.string().min(20).max(4000),
  filmUrl: z.url({protocol:/^https?$/}).max(1000).optional(),
  uploadId: z.string().min(1).max(80).optional(),
  trailerUrl: z.string().url().max(1000).optional(),
  websiteUrl: z.string().url().max(1000).optional(),
  socialUrl: z.string().url().max(1000).optional(),
  acnFilmId: z.string().max(120).optional(),
  aiTools: z.array(z.string().max(80)).max(30).default([]),
  rightsConfirmed: z.literal(true),
  aiNativeConfirmed: z.literal(true),
  company: z.string().max(0).optional(),
});

export async function POST(req: Request) {
  try {
    const json = await req.json();
    const parsed = SubmissionInput.safeParse(json);

    if (!parsed.success) {
      return NextResponse.json({ error: "Please complete the required fields correctly.", details: parsed.error.flatten() }, { status: 400 });
    }

    const { company, uploadId, ...data } = parsed.data;
    if (company) return NextResponse.json({ success: true }, { status: 201 });

    if(uploadId) {
      if(!sameOriginMutation(req))return NextResponse.json({error:"Forbidden"},{status:403});
      const ctx=await uploadContext();
      if(!ctx)return NextResponse.json({error:"Direct uploads are unavailable."},{status:403});
      const row=await getOwnedUpload(uploadId,ctx.account.id);
      if(!row || row.title!==data.filmTitle.trim() || ctx.account.email!==data.email.trim().toLowerCase())return NextResponse.json({error:"Upload reservation does not match this submission."},{status:409});
      if(row.videoId){
        const {libraryId,apiKey}=ctx.config;
        const check=await fetch("https://video.bunnycdn.com/library/"+libraryId+"/videos/"+row.videoId,{headers:{AccessKey:apiKey,Accept:"application/json"},cache:"no-store"});
        if(!check.ok)return NextResponse.json({error:"Unable to verify the video upload."},{status:502});
        const v=await check.json();
        if([5,6].includes(v.status))return NextResponse.json({error:"Video upload or encoding failed. Contact Front Door to recover this reservation."},{status:409});
        if(v.status!==4 || v.encodeProgress!==100 || !(v.length>0))return NextResponse.json({error:"Video is still processing. Keep this form open and click Submit Film again when encoding is complete."},{status:409});
      } else if(!data.filmUrl) return NextResponse.json({error:"A screening URL is required."},{status:400});
      const origin=process.env.ADMIN_CANONICAL_ORIGIN||"https://frontdoormedia.org";
      const result=await db.$transaction(async tx=>{
        const claimed=await tx.creatorUpload.updateMany({where:{id:row.id,accountId:ctx.account.id,consumedAt:null,expiresAt:{gt:new Date()},videoId:row.videoId,posterId:row.posterId,landscapeId:row.landscapeId},data:{consumedAt:new Date()}});
        if(claimed.count!==1)return null;
        const item=await tx.submission.create({data:{...data,creatorAccountId:ctx.account.id,email:ctx.account.email,filmUrl:data.filmUrl||origin,reviewVideoId:row.videoId,posterArtworkId:row.posterId,landscapeArtworkId:row.landscapeId,status:"NEW"}});
        if(row.videoId)await tx.submission.update({where:{id:item.id},data:{filmUrl:new URL("/api/admin/submission-video/"+item.id,origin).href}});
        return {id:item.id,filmTitle:item.filmTitle,status:item.status,createdAt:item.createdAt};
      });
      if(!result)return NextResponse.json({error:"Upload already submitted or expired."},{status:409});
      return NextResponse.json({success:true,submission:result},{status:201});
    }
    if(!data.filmUrl)return NextResponse.json({error:"A screening URL is required."},{status:400});
    const normalizedEmail = data.email.trim().toLowerCase();
    const account = await db.creatorAccount.findUnique({ where: { email: normalizedEmail } });

    const submission = await db.submission.create({
      data: {
        ...data,
        filmUrl: data.filmUrl,
        email: normalizedEmail,
        creatorAccountId: account?.id || null,
        trailerUrl: data.trailerUrl || null,
        websiteUrl: data.websiteUrl || null,
        socialUrl: data.socialUrl || null,
        acnFilmId: data.acnFilmId || null,
      },
      select: { id: true, filmTitle: true, status: true, createdAt: true },
    });

    return NextResponse.json({ success: true, submission }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to submit film.";
    console.error("POST /api/submissions failed:", error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
