import { NextRequest, NextResponse } from "next/server";
import { hasSarvamKey, synthesizeWithBulbul } from "@/lib/sarvam";
import type { SupportedLanguage } from "@/types/app";

const LANG_LABEL: Record<SupportedLanguage, string> = {
  "en-IN": "clear, concise English",
  "te-IN": "natural conversational Telugu (Telugu script)",
  "hi-IN": "natural conversational Hindi (Devanagari script)",
  "kn-IN": "natural conversational Kannada (Kannada script)",
  "ta-IN": "natural conversational Tamil (Tamil script)",
};

/**
 * Low-latency live form-correction cue endpoint for the 30 FPS MediaPipe camera coach.
 * Uses sarvam-105b-conversations (~250ms) + Bulbul v4 Flash WAV so your phone speaks corrections mid-rep.
 */
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      exercise: string;
      issueCode: string | null;
      cueText: string;
      measuredAngle: number | null;
      reps: number;
      formScore: number;
      language?: SupportedLanguage;
    };

    const language: SupportedLanguage = body.language ?? "en-IN";
    let spokenCue = body.cueText;

    if (hasSarvamKey()) {
      try {
        const res = await fetch("https://api.sarvam.ai/v2/chat/completions", {
          method: "POST",
          headers: {
            "api-subscription-key": process.env.SARVAM_API_KEY?.trim() ?? "",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: "sarvam-105b-conversations",
            messages: [
              {
                role: "system",
                content: `You are a calm, expert live gym form coach speaking to a lifter mid-set in ${LANG_LABEL[language]}.
Give ONE short spoken coaching cue (maximum 14 words, no exclamation marks, direct and actionable).`,
              },
              {
                role: "user",
                content: `Exercise: ${body.exercise}
Detected form issue: ${body.issueCode || "clean_rep"}
Measured joint reading: ${body.measuredAngle !== null ? `${body.measuredAngle}°` : "good"}
Coach note: ${body.cueText}
Reps completed: ${body.reps}, Form score: ${body.formScore}%`,
              },
            ],
            temperature: 0.3,
            max_tokens: 70,
          }),
          signal: AbortSignal.timeout(6000),
        });

        if (res.ok) {
          const data = (await res.json()) as {
            choices?: Array<{ message?: { content?: string } }>;
          };
          const text = (data.choices?.[0]?.message?.content ?? "").trim();
          if (text) spokenCue = text;
        }
      } catch {
        // Keep crisp fallback cueText
      }
    }

    const audioBase64 = await synthesizeWithBulbul(spokenCue, language);
    return NextResponse.json({ ok: true, spokenCue, audioBase64 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Form cue failed" },
      { status: 500 }
    );
  }
}
