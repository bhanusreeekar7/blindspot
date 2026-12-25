import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  analyzeFoodDeterministically,
  SAMPLE_REAL_LABELS,
} from "@/lib/additives-db";
import {
  estimateKnownProductNutrition,
  extractFoodLabelWithDocAI,
  generateVerdictAndSwaps,
  hasSarvamKey,
  inferProductFromFrontOcr,
  scoreFoodWithPrism,
  synthesizeWithBulbul,
} from "@/lib/sarvam";
import {
  identifyProductWithOpenRouterVision,
  searchOpenFoodFacts,
} from "@/lib/product-lookup";
import { setHubScan } from "@/lib/session-bus";
import type {
  FoodScanResult,
  HealthGoal,
  NutritionFacts,
  SupportedLanguage,
} from "@/types/app";

const MAX_UPLOAD_BYTES = 6 * 1024 * 1024;

const EMPTY_NUTRITION: NutritionFacts = {
  servingSizeG: null,
  basisLabel: "per 100g",
  caloriesPer100g: null,
  proteinPer100g: null,
  carbsPer100g: null,
  totalSugarPer100g: null,
  addedSugarPer100g: null,
  saturatedFatPer100g: null,
  sodiumMgPer100g: null,
  fiberPer100g: null,
};

export async function POST(req: NextRequest) {
  try {
    const contentType = req.headers.get("content-type") ?? "";
    let goal: HealthGoal = "gym_cut";
    let language: SupportedLanguage = "en-IN";
    let extractionSource: FoodScanResult["extractionSource"] = "document-ai-parse";

    let productName = "";
    let matchedBrand: string | undefined;
    let lookupNote: string | undefined;
    let frontClaims: string[] = [];
    let rawIngredients: string[] = [];
    let rawOcrText: string | undefined;
    let nutrition: NutritionFacts = { ...EMPTY_NUTRITION };

    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      const file = form.get("file");
      const goalVal = form.get("goal") as HealthGoal | null;
      const langVal = form.get("language") as SupportedLanguage | null;
      if (goalVal) goal = goalVal;
      if (langVal) language = langVal;

      if (!(file instanceof File)) {
        return NextResponse.json({ error: "Select or capture a product photo" }, { status: 400 });
      }
      if (file.size > MAX_UPLOAD_BYTES) {
        return NextResponse.json({ error: "Image exceeds 6 MB limit" }, { status: 413 });
      }
      if (!hasSarvamKey()) {
        return NextResponse.json(
          { error: "SARVAM_API_KEY is required in .env.local for live scanning" },
          { status: 400 }
        );
      }

      const buf = Buffer.from(await file.arrayBuffer());

      // Run Document AI Parse + optional free OpenRouter Vision in parallel!
      const [docResult, visionResult] = await Promise.all([
        extractFoodLabelWithDocAI(buf, file.name, file.type).catch(() => null),
        identifyProductWithOpenRouterVision(buf, file.type).catch(() => null),
      ]);

      rawOcrText = docResult?.rawOcrText || undefined;
      productName = visionResult?.productName || docResult?.productName || "";
      matchedBrand = visionResult?.brand || undefined;
      frontClaims = [
        ...(visionResult?.frontClaims ?? []),
        ...(docResult?.frontClaims ?? []),
      ];
      rawIngredients = docResult?.rawIngredients ?? [];
      nutrition = docResult?.nutrition ?? { ...EMPTY_NUTRITION };

      const hasPrintedNutrition =
        nutrition.totalSugarPer100g !== null ||
        nutrition.addedSugarPer100g !== null ||
        nutrition.caloriesPer100g !== null;

      // FRONT-OF-PACK PATH: No nutrition table printed on the photo -> look up the exact product!
      if (!hasPrintedNutrition) {
        let searchQuery = visionResult?.searchQuery || "";
        if (!searchQuery && rawOcrText) {
          const inferred = await inferProductFromFrontOcr(rawOcrText);
          if (inferred) {
            searchQuery = inferred.searchQuery;
            if (!productName || productName === "Unreadable photo") {
              productName = inferred.productName;
            }
            if (!matchedBrand && inferred.brand) matchedBrand = inferred.brand;
            frontClaims = [...frontClaims, ...inferred.frontClaims];
          }
        }

        if (searchQuery) {
          const offMatch = await searchOpenFoodFacts(searchQuery);
          if (offMatch) {
            productName = offMatch.productName;
            matchedBrand = offMatch.brand || matchedBrand;
            rawIngredients =
              offMatch.rawIngredients.length > 0 ? offMatch.rawIngredients : rawIngredients;
            nutrition = offMatch.nutrition;
            extractionSource = "openfoodfacts";
            lookupNote = offMatch.lookupNote;
          } else {
            const est = await estimateKnownProductNutrition(
              productName || searchQuery,
              matchedBrand ?? ""
            );
            if (est) {
              rawIngredients = est.rawIngredients;
              nutrition = est.nutrition;
              extractionSource = "product-estimate";
              lookupNote = `Estimated typical profile for "${productName || searchQuery}" — scan the back nutrition table for exact values`;
            }
          }
        }
      }
    } else {
      const body = (await req.json().catch(() => ({}))) as {
        sampleId?: string;
        productQuery?: string;
        goal?: HealthGoal;
        language?: SupportedLanguage;
      };
      if (body.goal) goal = body.goal;
      if (body.language) language = body.language;

      if (body.productQuery?.trim()) {
        const q = body.productQuery.trim();
        const offMatch = await searchOpenFoodFacts(q);
        if (offMatch) {
          productName = offMatch.productName;
          matchedBrand = offMatch.brand;
          rawIngredients = offMatch.rawIngredients;
          nutrition = offMatch.nutrition;
          extractionSource = "openfoodfacts";
          lookupNote = offMatch.lookupNote;
        } else {
          const est = await estimateKnownProductNutrition(q, "");
          if (est) {
            productName = q;
            rawIngredients = est.rawIngredients;
            nutrition = est.nutrition;
            extractionSource = "product-estimate";
            lookupNote = `Estimated typical profile for "${q}" — scan the back label to verify`;
          } else {
            return NextResponse.json(
              { error: `Could not find "${q}". Try including the brand name or snap the back label.` },
              { status: 404 }
            );
          }
        }
      } else {
        const sample =
          SAMPLE_REAL_LABELS.find((s) => s.id === body.sampleId) ?? SAMPLE_REAL_LABELS[0];
        productName = sample.productName;
        frontClaims = sample.frontClaims;
        rawIngredients = sample.rawIngredients;
        nutrition = sample.nutrition;
        extractionSource = "sample-label";
      }
    }

    const analysis = analyzeFoodDeterministically(
      rawIngredients,
      nutrition,
      frontClaims,
      goal
    );

    const [prism, narrative] = await Promise.all([
      scoreFoodWithPrism(productName || "Scanned product", frontClaims, rawIngredients, nutrition, goal),
      generateVerdictAndSwaps(productName || "Scanned product", analysis, goal, language),
    ]);

    const spokenAudioBase64 = await synthesizeWithBulbul(narrative.spokenVerdict, language);

    const scan: FoodScanResult = {
      id: randomUUID().slice(0, 10),
      productName: productName || "Unrecognized packet",
      matchedBrand,
      lookupNote,
      frontClaims: Array.from(new Set(frontClaims)),
      rawIngredients,
      rawOcrText,
      unreadableLabel: analysis.unreadableLabel,
      nutrition,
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
      extractionSource,
      createdAt: Date.now(),
    };

    setHubScan(scan);
    return NextResponse.json({ ok: true, scan }, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Scan failed" },
      { status: 500 }
    );
  }
}
