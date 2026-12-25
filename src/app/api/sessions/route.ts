import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createSession, listAllPacks } from "@/lib/session-store";
import type { SupportedLanguage } from "@/types/blindspot";

const createSchema = z.object({
  packId: z.string().min(1).default("caching"),
  language: z.enum(["hi-IN", "en-IN", "ta-IN", "te-IN"]).default("hi-IN"),
});

export async function GET() {
  return NextResponse.json({ packs: listAllPacks() });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const parsed = createSchema.safeParse(body);
    const packId = parsed.success ? parsed.data.packId : "caching";
    const language: SupportedLanguage = parsed.success ? parsed.data.language : "hi-IN";

    const session = createSession(packId, language);
    return NextResponse.json({ session }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create session" },
      { status: 500 }
    );
  }
}
