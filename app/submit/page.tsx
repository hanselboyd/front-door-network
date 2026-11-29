"use client";

import { FormEvent, useState, useEffect, useRef } from "react";
import { Upload } from "tus-js-client";

export default function SubmitPage() {
  const [status, setStatus] = useState("");
  const [sending, setSending] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [uploadEnabled,setUploadEnabled]=useState(false);
  const [fileMode,setFileMode]=useState(false);
  const pending=useRef<{id:string; video?:{libraryId:string;videoId:string;expirationTime:number;signature:string}; fingerprint:string; doneVideo:boolean;donePoster:boolean;doneLandscape:boolean}|null>(null);
  useEffect(()=>{fetch("/api/creator/uploads",{cache:"no-store"}).then(r=>r.json()).then(r=>setUploadEnabled(r.enabled===true)).catch(()=>{});},[]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSending(true);
    setStatus("");

    const form = new FormData(e.currentTarget);
    const payload = {
      creatorName: String(form.get("creatorName") || "").trim(),
      email: String(form.get("email") || "").trim(),
      filmTitle: String(form.get("filmTitle") || "").trim(),
      synopsis: String(form.get("synopsis") || "").trim(),
      filmUrl: fileMode ? undefined : String(form.get("filmUrl") || "").trim(),
      trailerUrl: String(form.get("trailerUrl") || "").trim() || undefined,
      websiteUrl: String(form.get("websiteUrl") || "").trim() || undefined,
      socialUrl: String(form.get("socialUrl") || "").trim() || undefined,
      acnFilmId: String(form.get("acnFilmId") || "").trim() || undefined,
      aiTools: String(form.get("aiTools") || "").split(",").map(v => v.trim()).filter(Boolean),
      rightsConfirmed: form.get("rightsConfirmed") === "on",
      aiNativeConfirmed: form.get("aiNativeConfirmed") === "on",
      company: String(form.get("company") || ""),
    };

    try {
      let uploadId:string|undefined;
      const file=(name:string)=>{const f=form.get(name);return f instanceof File && f.size>0?f:null;};
      const video=fileMode?file("filmFile"):null, poster=file("posterFile"), landscape=file("landscapeFile");
      if(fileMode && !video)throw new Error("Choose a video file.");
      if(video || poster || landscape){
        if(!uploadEnabled)throw new Error("Direct uploads are not enabled for this account.");
        if(video && (!/\\.(mp4|mov|m4v|webm)$/i.test(video.name) || video.size>2*1024*1024*1024))throw new Error("Choose an MP4, MOV, M4V or WebM video up to 2 GB for this pilot.");
        if([poster,landscape].some(f=>f && f.size>5*1024*1024))throw new Error("Each artwork file must be under 5 MB.");
        const fingerprint=JSON.stringify([payload.filmTitle,payload.email,video,poster,landscape].map(v=>v instanceof File?[v.name,v.size,v.lastModified]:v));
        if(pending.current && pending.current.fingerprint!==fingerprint)throw new Error("Keep the same title, email and files while this upload is pending. Reload to start a different submission.");
        if(!pending.current){
          setStatus("Preparing private review upload...");
          const r=await fetch("/api/creator/uploads",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({title:payload.filmTitle,email:payload.email,video:!!video,size:video?.size||0,rights:payload.rightsConfirmed,aiNative:payload.aiNativeConfirmed})});
          const body=await r.json();
          if(!r.ok)throw new Error(body.error||"Cannot start upload.");
          pending.current={id:body.id,video:body.video,fingerprint,doneVideo:false,donePoster:false,doneLandscape:false};
        }
        const p=pending.current; uploadId=p.id;
        if(video && p.video && !p.doneVideo){
          const grant=p.video;
          await new Promise<void>((resolve,reject)=>{
            const upload=new Upload(video,{endpoint:"https://video.bunnycdn.com/tusupload",headers:{AuthorizationSignature:grant.signature,AuthorizationExpire:String(grant.expirationTime),VideoId:grant.videoId,LibraryId:String(grant.libraryId)},metadata:{filetype:video.type||"video/mp4",title:payload.filmTitle},fingerprint:async()=>["frontdoor-review",grant.libraryId,grant.videoId,video.name,video.size,video.lastModified].join(":"),chunkSize:8*1024*1024,retryDelays:[0,1000,3000,5000,10000,20000],removeFingerprintOnSuccess:true,onError:reject,onProgress:(sent,total)=>setStatus("Uploading film · "+Math.floor(sent/total*100)+"%"),onSuccess:()=>resolve()});
            upload.findPreviousUploads().then(previous=>{if(previous.length)upload.resumeFromPreviousUpload(previous[0]);upload.start();}).catch(reject);
          });
          p.doneVideo=true;
        }
        for(const [kind,asset,key] of [["poster",poster,"donePoster"],["landscape",landscape,"doneLandscape"]] as const){
          if(asset && !p[key]){
            setStatus("Uploading "+kind+" artwork...");
            const r=await fetch("/api/creator/uploads/artwork?id="+encodeURIComponent(p.id)+"&kind="+kind,{method:"POST",headers:{"Content-Type":"application/octet-stream"},body:asset});
            const body=await r.json();if(!r.ok)throw new Error(body.error||"Artwork upload failed.");
            p[key]=true;
          }
        }
        setStatus("Verifying upload and submitting for private review...");
      }
      const res = await fetch("/api/submissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({...payload,uploadId}),
      });
      const text = await res.text();
      let body: any = null;
      try { body = text ? JSON.parse(text) : null; } catch {}

      if (!res.ok) throw new Error(body?.error || text || "Unable to submit film.");
      pending.current=null;
      setSubmitted(true);
      setStatus(`Submission received for "${payload.filmTitle}". Front Door will review it for programming consideration.`);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Unable to submit film.");
    } finally {
      setSending(false);
    }
  }

  return <div className="wrap">
    <nav className="nav">
      <a className="brand" href="/">FRONT DOOR</a>
      <div className="navlinks"><a href="/watch">WATCH</a><a href="/">NETWORK</a><a href="/creators/portal">CREATOR PORTAL</a><a href="/submit">SUBMIT</a></div>
    </nav>

    <main className="submitPage">
      <div className="pageIntro submitIntro">
        <div className="eyebrow">FILMMAKER INTAKE</div>
        <h1>SUBMIT TO FRONT DOOR</h1>
        <p>Front Door curates AI-native cinema for web and Roku distribution. Submit a completed film or secure screening link for programming consideration.</p>
      </div>

      <div className="submitGrid">
        <form className="submissionForm" onSubmit={submit}>
          <div className="formTwo">
            <label>Creator / Filmmaker Name<input name="creatorName" required /></label>
            <label>Email<input name="email" type="email" required /></label>
          </div>

          <label>Film Title<input name="filmTitle" required /></label>
          <label>Synopsis<textarea name="synopsis" required rows={6} minLength={20} placeholder="Tell us what the film is about and why it belongs on Front Door." /></label>
          <fieldset>
            <legend>Film delivery</legend>
            <label className="check"><input type="radio" name="delivery" checked={!fileMode} onChange={()=>setFileMode(false)} disabled={sending||!!pending.current} /> Screening URL</label>
            <label className="check"><input type="radio" name="delivery" checked={fileMode} onChange={()=>setFileMode(true)} disabled={!uploadEnabled||sending||!!pending.current} /> Upload video file</label>
            {!uploadEnabled && <p className="fieldNote">Direct upload is available to approved pilot accounts. <a href="/creators/portal">Sign in to Creator Portal</a> or submit a screening link.</p>}
            {fileMode ? <label>Upload Film<input name="filmFile" type="file" accept="video/mp4,video/quicktime,video/webm,.m4v" required disabled={sending}/><span className="fieldNote">Private review only. Pilot maximum declared size: 2 GB.</span></label> : <label>Film / Screening URL<input name="filmUrl" type="url" required placeholder="https://..."/><span className="fieldNote">Use an accessible review link.</span></label>}
          </fieldset>
          <label>Upload Poster<input name="posterFile" type="file" accept="image/jpeg,image/png,image/webp" disabled={!uploadEnabled||sending}/><span className="fieldNote">JPG, PNG or WebP · 5 MB maximum.</span></label>
          <label>Upload Landscape Artwork (optional)<input name="landscapeFile" type="file" accept="image/jpeg,image/png,image/webp" disabled={!uploadEnabled||sending}/><span className="fieldNote">16:9 recommended · 5 MB maximum.</span></label>
          <p className="fieldNote">Uploaded films and artwork are for programming review only, not public release. Keep this page open until your submission is confirmed.</p>

          <div className="formTwo">
            <label>Trailer URL<input name="trailerUrl" type="url" placeholder="https://..." /></label>
            <label>ACN Film ID<input name="acnFilmId" placeholder="Optional" /></label>
          </div>

          <div className="formTwo">
            <label>Website<input name="websiteUrl" type="url" placeholder="https://..." /></label>
            <label>Social / Creator Profile<input name="socialUrl" type="url" placeholder="https://..." /></label>
          </div>

          <label>AI Tools Used<input name="aiTools" placeholder="Runway, Veo, Kling, Midjourney..." /></label>

          <div className="submitChecks">
            <label className="check"><input type="checkbox" name="rightsConfirmed" required /> I control the rights necessary to submit and authorize Front Door to review this film.</label>
            <label className="check"><input type="checkbox" name="aiNativeConfirmed" required /> This film uses AI as a material part of its creative or production workflow.</label>
          </div>

          <input className="hpField" name="company" tabIndex={-1} autoComplete="off" aria-hidden="true" />

          <button className="btn submitButton" disabled={sending || submitted}>{sending ? "SUBMITTING..." : submitted ? "SUBMISSION RECEIVED" : "SUBMIT FILM →"}</button>
          {status && <div className={submitted ? "submitSuccess" : "adminMessage"}>{status}</div>}
        </form>

        <aside className="submitAside">
          <span className="tag">WHAT WE LOOK FOR</span>
          <h2>AI-native. Finished. Distinct.</h2>
          <p>Front Door is not a general upload platform. Programming is curated around films that use AI meaningfully and have a clear creative point of view.</p>
          <div className="submitCriteria">
            <div><strong>01</strong><span>Completed or review-ready film</span></div>
            <div><strong>02</strong><span>Clear rights to submit</span></div>
            <div><strong>03</strong><span>Material AI-native workflow</span></div>
            <div><strong>04</strong><span>Strong story, concept or visual identity</span></div>
          </div>
          <p className="submitNote">Submission does not guarantee distribution or placement. Accepted films are programmed into Front Door shelves and prepared for network delivery.</p>
        </aside>
      </div>
    </main>

    <footer className="footer publicFooter"><span>FRONT DOOR NETWORK · FILMMAKER INTAKE</span><a href="/sponsor">SPONSOR / PARTNER</a></footer>
  </div>;
}
