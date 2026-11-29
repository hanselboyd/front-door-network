"use client";
import {useEffect,useState} from "react";
export default function FilmLikeButton({slug}:{slug:string}) {
  const [liked,setLiked]=useState(false);
  const [ready,setReady]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const endpoint="/api/films/"+encodeURIComponent(slug)+"/like";
  useEffect(()=>{
    let active=true;
    setReady(false);setError("");
    fetch(endpoint,{cache:"no-store"}).then(async r=>{if(!r.ok)throw new Error("Feedback unavailable.");return r.json();}).then(data=>{if(active){setLiked(data.liked===true);setReady(true);}}).catch(()=>{if(active)setError("Feedback is temporarily unavailable.");});
    return ()=>{active=false;};
  },[endpoint]);
  async function toggle(){
    setBusy(true);setError("");
    try{
      const r=await fetch(endpoint,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({liked:!liked})});
      const data=await r.json();if(!r.ok)throw new Error(data.error||"Feedback could not be saved.");
      setLiked(data.liked===true);
    }catch(e){setError(e instanceof Error?e.message:"Feedback could not be saved.");}
    finally{setBusy(false);}
  }
  return <div className="filmFeedback"><button type="button" className={"filmLikeButton"+(liked?" isLiked":"")} disabled={!ready||busy} aria-pressed={liked} onClick={toggle}>
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 10v11H3V10zM7 10l5-7c2 0 3 2 2 5l-.4 2H20a2 2 0 0 1 2 2.4l-1.4 7A2 2 0 0 1 18.6 21H7"/></svg>
    {liked?"Liked":"Like"}
  </button><span role="status" className="feedbackNote">{error || (liked?"Thanks for your feedback.":"Enjoyed the film?")}</span></div>;
}
