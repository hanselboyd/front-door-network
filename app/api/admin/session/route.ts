import { NextResponse } from "next/server";
import { accessConfigured, authorized } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const configured = accessConfigured();
  const authenticated = configured && await authorized(req);
  return NextResponse.json({ configured, authenticated }, {
    status: configured && !authenticated ? 401 : 200,
    headers: { "Cache-Control": "no-store, private" },
  });
}
