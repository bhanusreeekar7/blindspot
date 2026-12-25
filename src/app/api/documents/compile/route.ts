import { NextRequest, NextResponse } from "next/server";
import { compileNotesToPack } from "@/lib/sarvam-client";
import {
  appendToolEvent,
  createSession,
  registerCustomPack,
} from "@/lib/session-store";
import type { SupportedLanguage } from "@/types/blindspot";

const MAX_FILE_BYTES = 4 * 1024 * 1024; // 4 MB guardrail (1-2 page lecture PDFs/images)

export async function POST(req: NextRequest) {
  const t0 = performance.now();

  try {
    const form = await req.formData();
    const file = form.get("file");
    const lang = (form.get("language") as SupportedLanguage) || "hi-IN";

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Please attach a PDF, image, or text notes file." }, { status: 400 });
    }

    if (file.size > MAX_FILE_BYTES) {
      return NextResponse.json(
        { error: "File exceeds 4 MB limit. Please upload a focused 1–2 page study handout." },
        { status: 413 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const { pack, source } = await compileNotesToPack(buffer, file.name, file.type);

    registerCustomPack(pack);
    const session = createSession(pack, lang);

    const latencyMs = Math.max(1, Math.round(performance.now() - t0));
    appendToolEvent(session, {
      tool: "document_compile",
      args: { file: file.name, engine: source },
      outcome: "ok",
      detail: `Compiled ${pack.nodes.length}-node BlindSpot blueprint from ${file.name}`,
      latencyMs,
    });

    return NextResponse.json({ ok: true, pack, session, source, latencyMs }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to compile document" },
      { status: 500 }
    );
  }
}
