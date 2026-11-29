import { test } from "node:test";
import assert from "node:assert/strict";
import { artworkMime, readArtwork, MAX_ARTWORK_BYTES } from "../lib/film-artwork";
test("artwork type allowlist rejects SVG and HTML", () => {
  assert.equal(artworkMime(Buffer.from("<svg onload='alert(1)'/>")),null);
  assert.equal(artworkMime(Buffer.from("<html>bad</html>")),null);
  assert.equal(artworkMime(Buffer.from([255,216,255,224,255,217])),"image/jpeg");
  assert.equal(artworkMime(Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10,0,0,0,13]),Buffer.from("IHDR")])),"image/png");
  assert.equal(artworkMime(Buffer.from("RIFF0000WEBPVP8X")),"image/webp");
});
test("artwork reader enforces actual stream size, not just claimed size", async () => {
  const request = new Request("https://example.com",{method:"POST",body:new Uint8Array(MAX_ARTWORK_BYTES+1)});
  await assert.rejects(readArtwork(request), /5 MB/);
});

import { randomBytes } from "node:crypto";
import { db } from "../lib/db";
import { tokenHash, ADMIN_COOKIE } from "../lib/admin-auth";
import { POST as upload } from "../app/api/admin/artwork/route";
import { GET as deliver } from "../app/api/artwork/[id]/route";
test("artwork upload requires trusted session; drafts are private; published artwork is public", async () => {
  const origin = "https://frontdoormedia.org";
  const token = randomBytes(32).toString("base64url"), hash = tokenHash(token);
  const jpeg = Buffer.concat([Buffer.from([255,216,255,224]),randomBytes(20),Buffer.from([255,217])]);
  const makeUpload = (signed:boolean, requestOrigin=origin, body=jpeg) => new Request(origin+"/api/admin/artwork", {method:"POST",headers:{origin:requestOrigin,...(signed?{cookie:ADMIN_COOKIE+"="+token}:{})},body:new Uint8Array(body)});
  let id="", filmId="";
  process.env.ADMIN_TRUSTED_DEVICE_ENABLED="true";
  try {
    await db.adminDeviceSession.create({data:{tokenHash:hash,expiresAt:new Date(Date.now()+60000)}});
    assert.equal((await upload(makeUpload(false))).status,401);
    assert.equal((await upload(makeUpload(true,"https://wrong.example"))).status,401);
    assert.equal((await upload(makeUpload(true,origin,Buffer.from("<svg/>")))).status,415);
    const res=await upload(makeUpload(true));
    assert.equal(res.status,201);
    const {url}=await res.json();
    id=url.split("/").pop();
    assert.equal((await upload(makeUpload(true))).status,201);
    assert.equal(await db.filmArtwork.count({where:{id}}),1);
    const get = (signed=false) => deliver(new Request(url,{headers:signed?{cookie:ADMIN_COOKIE+"="+token}:{}}),{params:Promise.resolve({id})});
    assert.equal((await get()).status,404);
    const privateImage=await get(true);
    assert.equal(privateImage.status,200);
    assert.equal(privateImage.headers.get("cache-control"),"private, no-store");
    assert.deepEqual(Buffer.from(await privateImage.arrayBuffer()),jpeg);
    const film=await db.film.create({data:{title:"Synthetic artwork test",slug:"test-"+id,synopsis:"Test",posterUrl:url,aiTools:[],status:"PUBLISHED"}});
    filmId=film.id;
    const publicImage=await get();
    assert.equal(publicImage.status,200);
    assert.equal(publicImage.headers.get("content-type"),"image/jpeg");
    await db.film.update({where:{id:filmId},data:{status:"DRAFT"}});
    assert.equal((await get()).status,404);
  } finally {
    if(filmId) await db.film.delete({where:{id:filmId}});
    if(id) await db.filmArtwork.deleteMany({where:{id}});
    await db.adminDeviceSession.deleteMany({where:{tokenHash:hash}});
    await db.$disconnect();
  }
});

import { canRetryBunnyUpload } from "../lib/bunny-upload-policy";
test("interrupted empty status-six record can be retried without permitting existing media to be overwritten", () => {
  const empty = {status:6,length:0,encodeProgress:0,hasOriginal:false,availableResolutions:""};
  assert.equal(canRetryBunnyUpload(empty),true);
  for (const status of [0,5,8]) assert.equal(canRetryBunnyUpload({...empty,status}),true);
  for (const status of [1,2,3,4,7,9,10,99]) assert.equal(canRetryBunnyUpload({...empty,status}),false);
  for (const existing of [{length:70},{encodeProgress:1},{hasOriginal:true},{originalHash:"existing"},{availableResolutions:"720p"},{length:undefined},{status:null}]) assert.equal(canRetryBunnyUpload({...empty,...existing}),false);
});

import { reviewConfig,pilotAllowed,reserveUpload,getOwnedUpload,uploadSignature,embedSignature } from "../lib/creator-upload";
import { POST as createSubmission } from "../app/api/submissions/route";
test("private creator uploads cannot use the production library or unapproved account",()=>{
  const keys=["BUNNY_REVIEW_LIBRARY_ID","BUNNY_REVIEW_API_KEY","BUNNY_REVIEW_TOKEN_KEY","BUNNY_STREAM_LIBRARY_ID","BUNNY_REVIEW_SECURITY_VERIFIED","CREATOR_UPLOAD_ACCOUNT_IDS"];
  const old=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
  try{
    Object.assign(process.env,{BUNNY_REVIEW_LIBRARY_ID:"1",BUNNY_STREAM_LIBRARY_ID:"1",BUNNY_REVIEW_API_KEY:"test",BUNNY_REVIEW_TOKEN_KEY:"test2",BUNNY_REVIEW_SECURITY_VERIFIED:"true",CREATOR_UPLOAD_ACCOUNT_IDS:"approved"});
    assert.equal(reviewConfig(),null);
    process.env.BUNNY_REVIEW_LIBRARY_ID="2";
    assert.equal(reviewConfig()?.libraryId,"2");
    assert.equal(pilotAllowed("approved"),true);
    assert.equal(pilotAllowed("unapproved"),false);
    process.env.BUNNY_REVIEW_SECURITY_VERIFIED="false";
    assert.equal(reviewConfig(),null);
    assert.equal(uploadSignature("2","test",123,"id").length,64);
    assert.equal(embedSignature("test2","id",123).length,64);
    assert.notEqual(uploadSignature("2","test",123,"id"),uploadSignature("2","test",124,"id"));
  }finally{for(const k of keys){if(old[k]===undefined)delete process.env[k];else process.env[k]=old[k];}}
});
test("upload reservations enforce account ownership and concurrent daily limits",async()=>{
  const a="synthetic-"+randomBytes(8).toString("hex");
  try{
    const rows=await Promise.all(Array.from({length:4},()=>reserveUpload(a,"Synthetic")));
    const accepted=rows.filter(r=>r!==null);
    assert.equal(accepted.length,3);
    assert.equal(await getOwnedUpload(accepted[0]!.id,"other"),null);
    assert.equal((await getOwnedUpload(accepted[0]!.id,a))?.id,accepted[0]!.id);
    await db.creatorUpload.update({where:{id:accepted[0]!.id},data:{consumedAt:new Date()}});
    assert.equal(await getOwnedUpload(accepted[0]!.id,a),null);
  }finally{await db.creatorUpload.deleteMany({where:{accountId:a}});await db.$disconnect();}
});
test("private submission upload references fail closed with upload feature off",async()=>{
  const prev=process.env.CREATOR_UPLOAD_ENABLED;
  process.env.CREATOR_UPLOAD_ENABLED="false";
  try{
    const r=await createSubmission(new Request("https://frontdoormedia.org/api/submissions",{method:"POST",headers:{origin:"https://frontdoormedia.org","content-type":"application/json"},body:JSON.stringify({creatorName:"Test Creator",email:"test@example.com",filmTitle:"Synthetic",synopsis:"A sufficiently long test synopsis.",uploadId:"made-up",rightsConfirmed:true,aiNativeConfirmed:true})}));
    assert.equal(r.status,403);
  }finally{if(prev===undefined)delete process.env.CREATOR_UPLOAD_ENABLED;else process.env.CREATOR_UPLOAD_ENABLED=prev;}
});
