"use client";
import { useEffect, useState } from "react";
import { requestActivationEmail } from "@/lib/admin-client";
export default function ActivateAdmin() {
  const [token, setToken] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const value = new URLSearchParams(window.location.hash.slice(1)).get("token") || "";
    setToken(value);
    if (window.location.hash) window.history.replaceState(null, "", window.location.pathname);
  }, []);
  async function activate() {
    setBusy(true);
    try {
      const res = await fetch("/api/admin/session", {
        method: "POST", credentials: "same-origin",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }),
      });
      if (!res.ok) { setMessage("Activation link invalid, expired or already used. Request a new link."); return; }
      setToken("");
      window.location.replace("/admin");
    } catch { setMessage("Unable to activate. Please try again."); }
    finally { setBusy(false); }
  }
  return <main className="controlRoom"><section className="adminPanel">
    <h1>Trust this browser</h1><p>Stay signed in to Front Door for 30 days. Continue only on your own device.</p>
    <button className="primaryAdmin" disabled={busy || !token} onClick={() => void activate()}>{busy ? "Verifying…" : "Trust this device"}</button>
    {!token && <button type="button" onClick={() => void requestActivationEmail().then(setMessage).catch(e => setMessage(e.message))}>Send activation email</button>}
    {message && <p role="alert">{message}</p>}
  </section></main>;
}
