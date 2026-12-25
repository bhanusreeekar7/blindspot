import { NextRequest, NextResponse } from "next/server";
import {
  answerFoodQuestion,
  hasSarvamKey,
  synthesizeWithBulbul,
  transcribeWithSaaras,
} from "@/lib/sarvam";
import { getHubState } from "@/lib/session-bus";
import type { FoodScanResult, SupportedLanguage } from "@/types/app";

export async function POST(req: NextRequest) {
  try {
    const contentType = req.headers.get("content-type") ?? "";
    let question = "";
    let language: SupportedLanguage = "en-IN";
    let scan: FoodScanResult | null = getHubState().activeScan;

    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      const audio = form.get("audio");
      const langVal = form.get("language") as SupportedLanguage | null;
      const scanJson = form.get("scan") as string | null;
      if (langVal) language = langVal;
      if (scanJson) {
        try {
          scan = JSON.parse(scanJson) as FoodScanResult;
        } catch {
          // Use hub scan
        }
      }
      if (!(audio instanceof Blob)) {
        return NextResponse.json({ error: "Missing voice recording" }, { status: 400 });
      }
      if (!hasSarvamKey()) {
        return NextResponse.json(
          { error: "Add SARVAM_API_KEY in .env.local for live Saaras v4 voice Q&A." },
          { status: 400 }
        );
      }
      const fname = audio instanceof File && audio.name ? audio.name : "question.wav";
      const stt = await transcribeWithSaaras(audio, fname, language);
      question = stt.transcript;
      if (!question) {
        return NextResponse.json({ error: "Couldn't hear speech clearly — try again." }, { status: 422 });
      }
    } else {
      const body = (await req.json().catch(() => ({}))) as {
        question?: string;
        language?: SupportedLanguage;
        scan?: FoodScanResult;
      };
      question = (body.question ?? "").trim();
      if (body.language) language = body.language;
      if (body.scan) scan = body.scan;
      if (!question) {
        return NextResponse.json({ error: "Empty question" }, { status: 400 });
      }
    }

    if (!scan) {
      return NextResponse.json({ error: "Scan a food label first." }, { status: 400 });
    }

    const answer = await answerFoodQuestion(scan, question, language);
    const audioBase64 = await synthesizeWithBulbul(answer, language);

    return NextResponse.json({
      ok: true,
      question,
      answer,
      audioBase64,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Voice Q&A failed" },
      { status: 500 }
    );
  }
}
