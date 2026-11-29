export const TRUSTED_SESSION = "__frontdoor_trusted_session__";
export function adminHeaders(key: string, contentType?: string): Record<string, string> {
  const headers: Record<string, string> = {};
  if (key && key !== TRUSTED_SESSION) headers["x-admin-key"] = key;
  if (contentType) headers["Content-Type"] = contentType;
  return headers;
}
export type AccessMode = "checking" | "trusted" | "legacy" | "error";
export async function checkAdminSession(): Promise<{ mode: AccessMode; key: string }> {
  try {
    const res = await fetch("/api/admin/session", { cache: "no-store", credentials: "same-origin" });
    const body = await res.json();
    if (body.configured === true || (res.ok && body.authenticated === true)) {
      try { localStorage.removeItem("frontdoor-admin-key"); } catch {}
      return { mode: "trusted", key: res.ok && body.authenticated === true ? TRUSTED_SESSION : "" };
    }
    if (res.ok && body.configured === false) {
      let key = "";
      try { key = localStorage.getItem("frontdoor-admin-key") || ""; } catch {}
      return { mode: "legacy", key };
    }
  } catch {}
  return { mode: "error", key: "" };
}
export function rememberLegacyKey(key: string) {
  if (key && key !== TRUSTED_SESSION) {
    try { localStorage.setItem("frontdoor-admin-key", key); } catch {}
  }
}

export async function signOutAdmin() {
  const res = await fetch("/api/admin/session", { method: "DELETE", credentials: "same-origin" });
  if (!res.ok) throw new Error("Sign out failed.");
  window.location.assign("/admin");
}

export async function requestActivationEmail() {
  const res = await fetch("/api/admin/activation-email", { method: "POST", credentials: "same-origin" });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error || "Unable to send activation email.");
  return "Activation email sent. Check your inbox and spam folder.";
}
