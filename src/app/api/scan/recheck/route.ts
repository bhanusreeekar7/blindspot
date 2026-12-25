import { NextRequest, NextResponse } from "next/server";
import { analyzeFoodDeterministically } from "@/lib/additives-db";
import {
  generateVerdictAndSwaps,
  scoreFoodWithPrism,
  synthesizeWithBulbul,
} from "@/lib/sarvam";
import { setHubScan } from "@/lib/session-bus";
import type { FoodScanResult, HealthGoal, SupportedLanguage } from "@/types/app";

/**
 * Instant profile/language re-evaluation when user flips Gym Cut -> Diabetic Parent -> Muscle Gain.
 * Re-runs deterministic engine + Sarvam Prism (~240ms) + Bulbul voice verdict without re-calling Document AI!
 */
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      scan: FoodScanResult;
      goal: HealthGoal;
      language: SupportedLanguage;
    };

    if (!body.scan) {
      return NextResponse.json({ error: "Missing scan object" }, { status: 400 });
    }

    const { scan, goal, language } = body;
    const analysis = analyzeFoodDeterministically(
      scan.rawIngredients,
      scan.nutrition,
      scan.frontClaims,
      goal
    );

    const [prism, narrative] = await Promise.all([
      scoreFoodWithPrism(
        scan.productName,
        scan.frontClaims,
        scan.rawIngredients,
        scan.nutrition,
        goal
      ),
      generateVerdictAndSwaps(scan.productName, analysis, goal, language),
    ]);

    const spokenAudioBase64 = await synthesizeWithBulbul(narrative.spokenVerdict, language);

    const updated: FoodScanResult = {
      ...scan,
      unreadableLabel: analysis.unreadableLabel,
      score: analysis.score,
      verdict: analysis.verdict,
      sugarGramsUsed: analysis.sugarGramsUsed,
      sugarCubesPer100g: analysis.sugarCubesPer100g,
      whoSugarPct: analysis.whoSugarPct,
      proteinCaloriePct: analysis.proteinCaloriePct,
      treadmillMinsToBurn: analysis.treadmillMinsToBurn,
      flags: analysis.flags,
      prism,
      swaps: narrative.swaps,
      spokenVerdict: narrative.spokenVerdict,
      spokenAudioBase64,
      goalUsed: goal,
      language,
    };

    setHubScan(updated);
    return NextResponse.json({ ok: true, scan: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Recheck failed" },
      { status: 500 }
    );
  }
}
