import { NextResponse } from "next/server";
import { hasSarvamApiKey } from "@/lib/sarvam-client";
import { getBudgetStatus } from "@/lib/session-store";

export async function GET() {
  const sarvamConfigured = hasSarvamApiKey();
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
    maxSessionSec: Number(process.env.BLINDSPOT_MAX_SESSION_SEC ?? 90),
    budget: getBudgetStatus(),
  });
}
