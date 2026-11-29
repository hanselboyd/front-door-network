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

import { GET as readLike, PUT as writeLike } from "../app/api/films/[slug]/like/route";
test("web likes are reversible, idempotent and restricted to published titles",async()=>{
  const origin="https://frontdoormedia.org", slug="feedback-test-"+randomBytes(12).toString("hex");
  const film=await db.film.create({data:{title:"Synthetic feedback test",slug,synopsis:"Synthetic",aiTools:[],status:"PUBLISHED",rokuEnabled:true}});
  const ctx={params:Promise.resolve({slug})}, url=origin+"/api/films/"+slug+"/like";
  try{
    const initial=await readLike(new Request(url),ctx);
    assert.equal(initial.status,200);
    assert.equal((await initial.json()).liked,false);
    const cookie=initial.headers.get("set-cookie")?.split(";")[0];
    assert.ok(cookie);
    const mutation=(liked:boolean,session=cookie,requestOrigin=origin)=>new Request(url,{method:"PUT",headers:{origin:requestOrigin,cookie:session||"","content-type":"application/json"},body:JSON.stringify({liked})});
    assert.equal((await writeLike(mutation(true,cookie,"https://other.example"),ctx)).status,403);
    assert.equal((await writeLike(mutation(true,""),ctx)).status,409);
    const results=await Promise.all([writeLike(mutation(true),ctx),writeLike(mutation(true),ctx)]);
    assert.ok(results.every(r=>r.status===200));
    assert.equal(await db.filmLike.count({where:{filmId:film.id}}),1);
    assert.equal((await (await readLike(new Request(url,{headers:{cookie}}),ctx)).json()).liked,true);
    assert.equal((await writeLike(mutation(false),ctx)).status,200);
    assert.equal(await db.filmLike.count({where:{filmId:film.id}}),0);
    await db.film.update({where:{id:film.id},data:{status:"DRAFT"}});
    assert.equal((await writeLike(mutation(true),ctx)).status,404);
    assert.equal((await readLike(new Request(url),ctx)).status,404);
  }finally{await db.film.delete({where:{id:film.id}});await db.$disconnect();}
});
