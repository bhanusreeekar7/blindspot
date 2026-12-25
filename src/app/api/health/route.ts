import { NextResponse } from "next/server";
import { hasSarvamKey } from "@/lib/sarvam";
import { getHubState } from "@/lib/session-bus";

export async function GET() {
  const sarvamConfigured = hasSarvamKey();
  const samvaadEmbedAppId = process.env.NEXT_PUBLIC_SAMVAAD_APP_ID?.trim() || null;

  return NextResponse.json({
    ok: true,
    mode: samvaadEmbedAppId
      ? "samvaad-agent"
      : sarvamConfigured
        ? "sarvam-live"
        : "demo",
    sarvamConfigured,
    samvaadConfigured: Boolean(samvaadEmbedAppId),
    samvaadEmbedAppId,
    hubRevision: getHubState().revision,
  });
}
