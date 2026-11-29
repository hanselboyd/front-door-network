import { NextResponse } from "next/server";
import { sameOriginMutation } from "@/lib/admin-auth";
import { sendActivationEmail } from "@/lib/admin-email";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store, private" };
export async function POST(req: Request) {
  if (!sameOriginMutation(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 403, headers });
  try {
    const result = await sendActivationEmail();
    if (result === "unavailable") return NextResponse.json({ error: "Email activation is not configured." }, { status: 503, headers });
    if (result === "limited") return NextResponse.json({ error: "An activation was recently requested. Check your inbox or try again later." }, { status: 429, headers });
    if (result !== "sent") return NextResponse.json({ error: "Email delivery could not be confirmed. Please try again later." }, { status: 502, headers });
    return NextResponse.json({ sent: true }, { headers });
  } catch { return NextResponse.json({ error: "Unable to request activation." }, { status: 503, headers }); }
}
