import type {
  FoodScanResult,
  FoodSwap,
  HealthGoal,
  NutritionFacts,
  PrismFoodScores,
  SupportedLanguage,
  WorkoutPrismCheck,
  WorkoutSet,
} from "@/types/app";
import type { DeterministicFoodAnalysis } from "@/lib/additives-db";
import { analyzeWorkoutSession, parseSetFromUtterance } from "@/lib/workout-engine";

const SARVAM_BASE = "https://api.sarvam.ai";

export function hasSarvamKey(): boolean {
  const k = process.env.SARVAM_API_KEY?.trim();
  return Boolean(k && k.length > 8 && !k.startsWith("your_"));
}

function authHeaders(json = true): Record<string, string> {
  const h: Record<string, string> = {
    "api-subscription-key": process.env.SARVAM_API_KEY?.trim() ?? "",
  };
  if (json) h["Content-Type"] = "application/json";
  return h;
}

const GOAL_LABEL: Record<HealthGoal, string> = {
  gym_cut: "Gym Fat-Loss Cut (high protein, strict sugar and oil limit)",
  muscle_gain: "Lean Muscle Gain (high protein density, clean calories)",
  diabetic_parent: "Diabetic / Blood-Sugar Safe (strict low GI, avoid sugar spikes)",
  clean_daily: "Clean Everyday Eating (avoid ultra-processed additives and palm oil)",
};

const LANG_INSTRUCTION: Record<SupportedLanguage, string> = {
  "en-IN": "clear, direct English",
  "te-IN": "natural conversational Telugu (using Telugu script)",
  "hi-IN": "natural conversational Hindi (using Devanagari or clean Hinglish)",
  "kn-IN": "natural conversational Kannada (using Kannada script)",
  "ta-IN": "natural conversational Tamil (using Tamil script)",
};

/**
 * 1. Saaras v4 — Speech-to-Text across English, Telugu, Hindi, Kannada, Tamil
 */
export async function transcribeWithSaaras(
  audioBlob: Blob,
  filename: string,
  language: SupportedLanguage
): Promise<{ transcript: string; latencyMs: number }> {
  const t0 = performance.now();
  const form = new FormData();
  form.append("file", audioBlob, filename);
  form.append("model", "saaras:v4");
  form.append("mode", language === "en-IN" ? "transcribe" : "codemix");
  form.append("language_code", language);

  const res = await fetch(`${SARVAM_BASE}/speech-to-text`, {
    method: "POST",
    headers: authHeaders(false),
    body: form,
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) {
    const err = await res.text().catch(() => "");
    throw new Error(`Saaras v4 HTTP ${res.status}: ${err.slice(0, 140)}`);
  }

  const data = (await res.json()) as { transcript?: string };
  return {
    transcript: (data.transcript ?? "").trim(),
    latencyMs: Math.max(1, Math.round(performance.now() - t0)),
  };
}

/**
 * 2. Bulbul v4 Flash — Text-to-Speech (WAV base64) in English, Telugu, Hindi, Kannada, Tamil
 */
export async function synthesizeWithBulbul(
  text: string,
  language: SupportedLanguage
): Promise<string | undefined> {
  if (!hasSarvamKey() || !text.trim()) return undefined;
  try {
    const res = await fetch(`${SARVAM_BASE}/text-to-speech`, {
      method: "POST",
      headers: authHeaders(true),
      body: JSON.stringify({
        text: text.slice(0, 480),
        target_language_code: language,
        model: "bulbul:v4-flash",
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return undefined;
    const data = (await res.json()) as { audios?: string[] };
    return data.audios?.[0];
  } catch {
    return undefined;
  }
}

export interface ExtractedLabelData {
  productName: string;
  frontClaims: string[];
  rawIngredients: string[];
  rawOcrText: string;
  nutrition: NutritionFacts;
}

/**
 * Deterministic regex safety-net extractor for Indian FSSAI nutrition tables
 * so high-sugar numbers like "Total Sugars 30g" or "Sugar: 30.0 g" are never missed.
 */
function parseNutritionRegex(rawText: string): Partial<NutritionFacts> {
  const clean = rawText.replace(/\|/g, " ").replace(/\s+/g, " ");
  const grab = (patterns: RegExp[]): number | null => {
    for (const re of patterns) {
      const m = clean.match(re);
      if (m && m[1]) {
        const n = Number(m[1]);
        if (Number.isFinite(n) && n >= 0 && n <= 5000) return n;
      }
    }
    return null;
  };

  return {
    caloriesPer100g: grab([
      /(?:energy|calories)[^0-9]{0,20}(\d+(?:\.\d+)?)\s*k?cal/i,
      /(\d+(?:\.\d+)?)\s*kcal/i,
    ]),
    proteinPer100g: grab([/protein[^0-9]{0,18}(\d+(?:\.\d+)?)\s*g?/i]),
    carbsPer100g: grab([/(?:total\s+)?carbohydrate(?:s)?[^0-9]{0,18}(\d+(?:\.\d+)?)\s*g?/i]),
    totalSugarPer100g: grab([
      /total\s+sugars?[^0-9]{0,18}(\d+(?:\.\d+)?)\s*g?/i,
      /of\s+which\s+sugars?[^0-9]{0,18}(\d+(?:\.\d+)?)\s*g?/i,
      /\bsugars?\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*g/i,
    ]),
    addedSugarPer100g: grab([/added\s+sugars?[^0-9]{0,18}(\d+(?:\.\d+)?)\s*g?/i]),
    saturatedFatPer100g: grab([/saturated\s+fat(?:ty\s+acids?)?[^0-9]{0,18}(\d+(?:\.\d+)?)\s*g?/i]),
    sodiumMgPer100g: grab([/sodium[^0-9]{0,18}(\d+(?:\.\d+)?)\s*m?g/i]),
    fiberPer100g: grab([/(?:dietary\s+)?fib(?:er|re)[^0-9]{0,18}(\d+(?:\.\d+)?)\s*g?/i]),
  };
}

/**
 * 3. Sarvam Document AI PARSE (POST /doc-ai/v1/job/parse) + Sarvam 105B Structured Label Parser
 * Uses full-page Document AI Parse (reads every block & table cell on real camera photos, ~1.5s)
 * then parses verbatim OCR text with Sarvam 105B + deterministic regex cross-check.
 */
export async function extractFoodLabelWithDocAI(
  fileBuffer: Buffer,
  filename: string,
  mimeType: string
): Promise<ExtractedLabelData> {
  const form = new FormData();
  form.append(
    "file",
    new Blob([new Uint8Array(fileBuffer)], { type: mimeType || "image/jpeg" }),
    filename || "label.jpg"
  );
  form.append("language", "en-IN");
  form.append("output_format", "json");

  const submitRes = await fetch(`${SARVAM_BASE}/doc-ai/v1/job/parse`, {
    method: "POST",
    headers: authHeaders(false),
    body: form,
    signal: AbortSignal.timeout(20000),
  });

  if (!submitRes.ok) {
    const err = await submitRes.text().catch(() => "");
    throw new Error(`Document AI Parse HTTP ${submitRes.status}: ${err.slice(0, 160)}`);
  }

  const { job_id } = (await submitRes.json()) as { job_id?: string };
  if (!job_id) throw new Error("Document AI did not return a job_id");

  let rawOcrText = "";

  for (let i = 0; i < 16; i += 1) {
    await new Promise((r) => setTimeout(r, 1200));
    const stRes = await fetch(`${SARVAM_BASE}/doc-ai/v1/job/${job_id}/status`, {
      headers: authHeaders(false),
      signal: AbortSignal.timeout(8000),
    });
    if (!stRes.ok) continue;
    const stJson = (await stRes.json()) as { status?: string };
    const status = stJson.status;

    if (status === "completed" || status === "partially_completed") {
      const resFetch = await fetch(`${SARVAM_BASE}/doc-ai/v1/job/${job_id}/results`, {
        headers: authHeaders(false),
        signal: AbortSignal.timeout(10000),
      });
      if (!resFetch.ok) throw new Error(`Document AI results HTTP ${resFetch.status}`);
      const payload = (await resFetch.json()) as {
        documents?: Array<{
          pages?: Array<{
            blocks?: Array<{ text?: string; reading_order?: number }>;
          }>;
        }>;
      };

      const blocks: Array<{ text?: string; reading_order?: number }> = [];
      for (const doc of payload.documents ?? []) {
        for (const page of doc.pages ?? []) {
          for (const b of page.blocks ?? []) {
            if (b.text?.trim()) blocks.push(b);
          }
        }
      }
      blocks.sort((a, b) => (a.reading_order ?? 0) - (b.reading_order ?? 0));
      rawOcrText = blocks.map((b) => b.text?.trim()).filter(Boolean).join("\n");
      break;
    }

    if (status === "failed") {
      throw new Error("Could not read this photo. Hold closer to the nutrition table and retake.");
    }
  }

  if (!rawOcrText.trim()) {
    return {
      productName: "Unreadable photo",
      frontClaims: [],
      rawIngredients: [],
      rawOcrText: "",
      nutrition: {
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
      },
    };
  }

  // Cross-check with deterministic regex first
  const regexFacts = parseNutritionRegex(rawOcrText);

  // Use Sarvam 105B Conversations (fast, structured JSON) to faithfully structure the verbatim OCR text
  let llmParsed: Record<string, unknown> = {};
  try {
    const parseRes = await fetch(`${SARVAM_BASE}/v2/chat/completions`, {
      method: "POST",
      headers: authHeaders(true),
      body: JSON.stringify({
        model: "sarvam-105b-conversations",
        messages: [
          {
            role: "system",
            content: `You extract exact food nutrition facts and ingredients from raw OCR text of an Indian food packet (ice cream, snacks, biscuits, drinks, protein bars).
STRICT RULES:
1. Extract ONLY values actually present in the OCR text. Use null if a field is NOT printed in the OCR text — NEVER invent 0 when unknown!
2. If the table shows values per 100ml or per serving (e.g. per 50g / 60ml / 1 scoop), record the exact printed values AND set basis_label accurately (e.g. "per 100ml" or "per 60g serving"). If both per-100g and per-serving columns appear, prefer the per-100g / per-100ml column.
3. Never drop Sugar / Total Sugars / Added Sugars! Pay close attention to rows like "Total Sugars 30g", "Of which sugars 28g", "Added Sugars 24g".
4. Return ONLY valid JSON with keys:
{
  "product_name": string,
  "front_claims": string[],
  "ingredients": string[],
  "serving_size_g": number | null,
  "basis_label": string,
  "calories_per_100g": number | null,
  "protein_per_100g": number | null,
  "carbs_per_100g": number | null,
  "total_sugar_per_100g": number | null,
  "added_sugar_per_100g": number | null,
  "saturated_fat_per_100g": number | null,
  "sodium_mg_per_100g": number | null,
  "fiber_per_100g": number | null
}`,
          },
          {
            role: "user",
            content: `RAW OCR TEXT FROM PACKET:\n${rawOcrText.slice(0, 4500)}`,
          },
        ],
        temperature: 0.1,
        max_tokens: 700,
      }),
      signal: AbortSignal.timeout(12000),
    });

    if (parseRes.ok) {
      const j = (await parseRes.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const raw = (j.choices?.[0]?.message?.content ?? "").trim();
      const match = raw.match(/\{[\s\S]*\}/);
      if (match) {
        llmParsed = JSON.parse(match[0]) as Record<string, unknown>;
      }
    }
  } catch (err) {
    console.warn("[BlindSpot] OCR JSON structuring fallback to regex:", err);
  }

  const toNum = (v: unknown): number | null => {
    if (typeof v === "number" && Number.isFinite(v)) return v;
    if (typeof v === "string") {
      const m = v.match(/[\d.]+/);
      return m ? Number(m[0]) : null;
    }
    return null;
  };

  // Fallback ingredient line extraction if LLM missed it
  let rawIngredients: string[] = Array.isArray(llmParsed.ingredients)
    ? llmParsed.ingredients.map((x) => String(x).trim()).filter(Boolean)
    : [];

  if (rawIngredients.length === 0) {
    const ingMatch = rawOcrText.match(/ingredients?\s*[:\-]\s*([^\n]+(?:\n[^\n]+)?)/i);
    if (ingMatch?.[1]) {
      rawIngredients = ingMatch[1]
        .split(/,|;/)
        .map((s) => s.trim())
        .filter((s) => s.length > 1);
    }
  }

  const frontClaims = Array.isArray(llmParsed.front_claims)
    ? llmParsed.front_claims.map((x) => String(x).trim()).filter(Boolean)
    : [];

  // Merge LLM + Regex safety net (never lose a printed sugar number!)
  const totalSugar = toNum(llmParsed.total_sugar_per_100g) ?? regexFacts.totalSugarPer100g ?? null;
  const addedSugar = toNum(llmParsed.added_sugar_per_100g) ?? regexFacts.addedSugarPer100g ?? null;

  return {
    productName:
      typeof llmParsed.product_name === "string" && llmParsed.product_name.trim()
        ? llmParsed.product_name.trim()
        : rawOcrText.split("\n")[0]?.slice(0, 42) || "Scanned Food Label",
    frontClaims,
    rawIngredients,
    rawOcrText,
    nutrition: {
      servingSizeG: toNum(llmParsed.serving_size_g),
      basisLabel:
        typeof llmParsed.basis_label === "string" && llmParsed.basis_label.trim()
          ? llmParsed.basis_label.trim()
          : "per 100g",
      caloriesPer100g: toNum(llmParsed.calories_per_100g) ?? regexFacts.caloriesPer100g ?? null,
      proteinPer100g: toNum(llmParsed.protein_per_100g) ?? regexFacts.proteinPer100g ?? null,
      carbsPer100g: toNum(llmParsed.carbs_per_100g) ?? regexFacts.carbsPer100g ?? null,
      totalSugarPer100g: totalSugar,
      addedSugarPer100g: addedSugar,
      saturatedFatPer100g:
        toNum(llmParsed.saturated_fat_per_100g) ?? regexFacts.saturatedFatPer100g ?? null,
      sodiumMgPer100g: toNum(llmParsed.sodium_mg_per_100g) ?? regexFacts.sodiumMgPer100g ?? null,
      fiberPer100g: toNum(llmParsed.fiber_per_100g) ?? regexFacts.fiberPer100g ?? null,
    },
  };
}

/**
 * 4. Sarvam Prism (POST /v2/systemone) — Calibrated Food Claim & Goal Probabilities
 */
export async function scoreFoodWithPrism(
  productName: string,
  frontClaims: string[],
  rawIngredients: string[],
  nutrition: NutritionFacts,
  goal: HealthGoal
): Promise<PrismFoodScores> {
  const t0 = performance.now();
  const heuristicFallback = (): PrismFoodScores => {
    const sugar = nutrition.totalSugarPer100g ?? nutrition.addedSugarPer100g;
    const ing = rawIngredients.join(" ").toLowerCase();
    const hasUltra = /ins\s*\d+|palmolein|palm oil|maltodextrin|liquid glucose|emulsifier/.test(ing);
    const fits =
      sugar === null
        ? 0.5
        : goal === "diabetic_parent"
          ? sugar <= 5 && !ing.includes("maltodextrin")
            ? 0.82
            : 0.12
          : sugar <= 10 && !hasUltra
            ? 0.84
            : 0.2;

    return {
      marketingMisleading:
        frontClaims.length > 0 && ((sugar !== null && sugar >= 15) || hasUltra) ? 0.86 : 0.28,
      bloodSugarSpike:
        (sugar !== null && sugar >= 20) || ing.includes("maltodextrin")
          ? 0.92
          : sugar !== null && sugar >= 10
            ? 0.58
            : 0.2,
      ultraProcessed: hasUltra ? 0.88 : 0.2,
      fitsGoal: fits,
      source: "heuristic",
      latencyMs: Math.max(1, Math.round(performance.now() - t0)),
    };
  };

  if (!hasSarvamKey()) return heuristicFallback();

  try {
    const state = `Product: ${productName}
Front Claims: ${frontClaims.join(", ") || "None"}
Ingredients: ${rawIngredients.join(", ") || "Not visible"}
Nutrition (${nutrition.basisLabel}): kcal=${nutrition.caloriesPer100g ?? "unknown"}, protein=${nutrition.proteinPer100g ?? "unknown"}g, total_sugar=${nutrition.totalSugarPer100g ?? "unknown"}g, added_sugar=${nutrition.addedSugarPer100g ?? "unknown"}g, sat_fat=${nutrition.saturatedFatPer100g ?? "unknown"}g, sodium=${nutrition.sodiumMgPer100g ?? "unknown"}mg
User Goal: ${GOAL_LABEL[goal]}`;

    const res = await fetch(`${SARVAM_BASE}/v2/systemone`, {
      method: "POST",
      headers: authHeaders(true),
      body: JSON.stringify({
        model: "sarvam-prism",
        state,
        questions: {
          marketing_misleading: {
            type: "noul",
            instructions:
              "Do the actual ingredients or high sugar/oil content contradict or undermine any health-oriented positioning?",
          },
          blood_sugar_spike: {
            type: "noul",
            instructions:
              "Will this product cause a sharp blood-glucose spike due to high sugar, liquid glucose, maltodextrin, or refined flour?",
          },
          ultra_processed: {
            type: "noul",
            instructions:
              "Is this an ultra-processed industrial food containing emulsifiers, INS additives, palm oil, or synthetic preservatives?",
          },
          fits_goal: {
            type: "noul",
            instructions: `Is this product a genuinely good fit for someone whose goal is: ${GOAL_LABEL[goal]}?`,
          },
        },
      }),
      signal: AbortSignal.timeout(7000),
    });

    if (!res.ok) return heuristicFallback();
    const data = (await res.json()) as { answers?: Record<string, { noul?: number }> };
    const a = data.answers ?? {};
    return {
      marketingMisleading: a.marketing_misleading?.noul ?? 0.5,
      bloodSugarSpike: a.blood_sugar_spike?.noul ?? 0.5,
      ultraProcessed: a.ultra_processed?.noul ?? 0.5,
      fitsGoal: a.fits_goal?.noul ?? 0.5,
      source: "prism",
      latencyMs: Math.max(1, Math.round(performance.now() - t0)),
    };
  } catch {
    return heuristicFallback();
  }
}

/**
 * 5. Sarvam 105B Conversations — Crisp Spoken Verdict + Clean Indian Swaps
 */
export async function generateVerdictAndSwaps(
  productName: string,
  analysis: DeterministicFoodAnalysis,
  goal: HealthGoal,
  language: SupportedLanguage
): Promise<{ spokenVerdict: string; swaps: FoodSwap[] }> {
  if (analysis.unreadableLabel) {
    return {
      spokenVerdict:
        "I could not read the nutrition table or ingredients clearly from this photo. Move closer to the back label in bright light and scan again.",
      swaps: analysis.defaultSwaps,
    };
  }

  const topFlags = analysis.flags
    .slice(0, 3)
    .map((f) => f.title)
    .join(", ");

  const sugarText =
    analysis.sugarGramsUsed !== null
      ? `${analysis.sugarGramsUsed}g sugar (${analysis.sugarCubesPer100g} teaspoons)`
      : "sugar amount not visible on this photo";

  const fallbackVerdict = `${productName} scores ${analysis.score} out of 100 for your goal. Detected ${sugarText}${topFlags ? ` and ${topFlags}` : ""}.`;

  if (!hasSarvamKey()) {
    return { spokenVerdict: fallbackVerdict, swaps: analysis.defaultSwaps };
  }

  try {
    const res = await fetch(`${SARVAM_BASE}/v2/chat/completions`, {
      method: "POST",
      headers: authHeaders(true),
      body: JSON.stringify({
        model: "sarvam-105b-conversations",
        messages: [
          {
            role: "system",
            content: `You are BlindSpot, a direct, honest nutrition and fitness assistant.
STRICT RULES:
1. NEVER invent numbers or say "sugar free" unless sugar is explicitly 0g. Cite ONLY the exact numbers provided.
2. No exclamation marks. Calm, practical tone.
3. Return ONLY valid JSON with keys:
- "spokenVerdict": 2 short spoken sentences in ${LANG_INSTRUCTION[language]} (max 34 words).
- "swaps": array of 2 realistic everyday Indian alternatives (each with "name", "whyBetter", "approxPriceInr").`,
          },
          {
            role: "user",
            content: `Product: ${productName}
Goal: ${GOAL_LABEL[goal]}
Score: ${analysis.score}/100 (${analysis.verdict})
Sugar detected: ${sugarText}
Treadmill burn equivalent: ${analysis.treadmillMinsToBurn ?? "unknown"} mins
Flags: ${topFlags || "No major red flags detected"}`,
          },
        ],
        temperature: 0.3,
        max_tokens: 340,
      }),
      signal: AbortSignal.timeout(9000),
    });

    if (!res.ok) return { spokenVerdict: fallbackVerdict, swaps: analysis.defaultSwaps };
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const raw = (data.choices?.[0]?.message?.content ?? "").trim();
    const match = raw.match(/\{[\s\S]*\}/);
    if (!match) return { spokenVerdict: fallbackVerdict, swaps: analysis.defaultSwaps };

    const parsed = JSON.parse(match[0]) as {
      spokenVerdict?: string;
      swaps?: FoodSwap[];
    };

    return {
      spokenVerdict: parsed.spokenVerdict?.trim() || fallbackVerdict,
      swaps:
        Array.isArray(parsed.swaps) && parsed.swaps.length > 0
          ? parsed.swaps.slice(0, 2)
          : analysis.defaultSwaps,
    };
  } catch {
    return { spokenVerdict: fallbackVerdict, swaps: analysis.defaultSwaps };
  }
}

/**
 * 6. Voice Q&A grounded strictly in the scanned packet
 */
export async function answerFoodQuestion(
  scan: FoodScanResult,
  question: string,
  language: SupportedLanguage
): Promise<string> {
  if (!hasSarvamKey()) {
    return `${scan.productName} scored ${scan.score ?? "N/A"}/100. Sugar detected: ${scan.sugarGramsUsed !== null ? `${scan.sugarGramsUsed}g` : "not readable"}.`;
  }

  const res = await fetch(`${SARVAM_BASE}/v2/chat/completions`, {
    method: "POST",
    headers: authHeaders(true),
    body: JSON.stringify({
      model: "sarvam-105b-conversations",
      messages: [
        {
          role: "system",
          content: `You are BlindSpot, a calm, direct nutrition and gym assistant answering a question about a scanned food packet.
Reply in 2 short spoken sentences in ${LANG_INSTRUCTION[language]}.
STRICT RULE: Cite ONLY the facts in the scanned packet below. Never say sugar-free unless sugar is explicitly 0g.

SCANNED PACKET:
Name: ${scan.productName}
Goal: ${GOAL_LABEL[scan.goalUsed]}
Score: ${scan.score ?? "unreadable"}/100 (${scan.verdict})
Sugar (${scan.nutrition.basisLabel}): ${scan.sugarGramsUsed !== null ? `${scan.sugarGramsUsed}g (${scan.sugarCubesPer100g} tsp)` : "not visible"}
Protein: ${scan.nutrition.proteinPer100g ?? "unknown"}g | Calories: ${scan.nutrition.caloriesPer100g ?? "unknown"} kcal
Ingredients: ${scan.rawIngredients.join(", ") || "not visible"}
Detected flags: ${scan.flags.map((f) => f.title).join("; ") || "None"}`,
        },
        { role: "user", content: question },
      ],
      temperature: 0.3,
      max_tokens: 180,
    }),
    signal: AbortSignal.timeout(10000),
  });

  if (!res.ok) throw new Error(`Sarvam chat HTTP ${res.status}`);
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  return (data.choices?.[0]?.message?.content ?? "").trim() || "Could not analyze that question.";
}

/**
 * 7. Sarvam Prism — Workout Injury / Fatigue Check
 */
export async function scoreWorkoutWithPrism(
  utterance: string,
  sets: WorkoutSet[]
): Promise<WorkoutPrismCheck> {
  const t0 = performance.now();
  const fallback = (): WorkoutPrismCheck => {
    const lower = utterance.toLowerCase();
    const pain = /(pain|dard|tight|pinch|hurt|strain|sharp)/.test(lower);
    const tired = /(exhausted|dead|tired|thak|fail|heavy|rpe 10)/.test(lower);
    return {
      injuryRisk: pain ? 0.87 : 0.12,
      fatigueHigh: tired ? 0.82 : sets.length >= 6 ? 0.65 : 0.25,
      progressiveOverload: sets.length >= 2 ? 0.78 : 0.45,
      source: "heuristic",
      latencyMs: Math.max(1, Math.round(performance.now() - t0)),
    };
  };

  if (!hasSarvamKey()) return fallback();

  try {
    const recentSets = sets
      .slice(0, 6)
      .map((s) => `${s.exercise} ${s.weightKg}kg x ${s.reps}${s.painNote ? ` (pain: ${s.painNote})` : ""}`)
      .join("; ");

    const res = await fetch(`${SARVAM_BASE}/v2/systemone`, {
      method: "POST",
      headers: authHeaders(true),
      body: JSON.stringify({
        model: "sarvam-prism",
        state: `Gym utterance: "${utterance}"\nSets logged today: ${recentSets || "None yet"}`,
        questions: {
          injury_risk: {
            type: "noul",
            instructions:
              "Did the lifter mention joint pain, pinching, sharp tightness, or unsafe form fatigue that signals injury risk?",
          },
          fatigue_high: {
            type: "noul",
            instructions: "Is the lifter showing high fatigue, hitting failure, or needing extra rest?",
          },
          progressive_overload: {
            type: "noul",
            instructions:
              "Is the lifter logging structured working sets with concrete weight/reps or asking how to progress safely?",
          },
        },
      }),
      signal: AbortSignal.timeout(7000),
    });

    if (!res.ok) return fallback();
    const data = (await res.json()) as { answers?: Record<string, { noul?: number }> };
    const a = data.answers ?? {};
    return {
      injuryRisk: a.injury_risk?.noul ?? 0.15,
      fatigueHigh: a.fatigue_high?.noul ?? 0.3,
      progressiveOverload: a.progressive_overload?.noul ?? 0.6,
      source: "prism",
      latencyMs: Math.max(1, Math.round(performance.now() - t0)),
    };
  } catch {
    return fallback();
  }
}

export interface WorkoutTurnResult {
  loggedSetInput: {
    exercise: string;
    weightKg: number;
    reps: number;
    rpe?: number;
    painNote?: string;
  } | null;
  restSeconds: number | null;
  coachReply: string;
  toolUsed?: string;
}

/**
 * 8. Sarvam 105B Tool-Calling Hands-Free Gym Spotter
 */
export async function runWorkoutCoachTurn(
  utterance: string,
  existingSets: WorkoutSet[],
  goal: HealthGoal,
  language: SupportedLanguage
): Promise<WorkoutTurnResult> {
  const summary = analyzeWorkoutSession(existingSets);
  let loggedSetInput: WorkoutTurnResult["loggedSetInput"] = null;
  let restSeconds: number | null = null;
  let toolUsed: string | undefined;

  if (hasSarvamKey()) {
    try {
      const res = await fetch(`${SARVAM_BASE}/v2/chat/completions`, {
        method: "POST",
        headers: authHeaders(true),
        body: JSON.stringify({
          model: "sarvam-105b",
          messages: [
            {
              role: "system",
              content: `You are BlindSpot, a hands-free gym spotter.
If the user mentions doing a set (exercise, weight, reps, or pain), call log_set.
If they ask for a rest timer, call start_rest_timer.
Goal: ${GOAL_LABEL[goal]}. Logged sets today: ${summary.totalSets} (${summary.totalVolumeKg} kg).`,
            },
            { role: "user", content: utterance },
          ],
          tools: [
            {
              type: "function",
              function: {
                name: "log_set",
                description:
                  "Log a completed gym set with exercise name, weight in kg, reps, optional RPE, and any pain/tightness note.",
                parameters: {
                  type: "object",
                  properties: {
                    exercise: { type: "string" },
                    weight_kg: { type: "number" },
                    reps: { type: "number" },
                    rpe: { type: "number" },
                    pain_note: { type: "string" },
                  },
                  required: ["exercise", "reps"],
                },
              },
            },
            {
              type: "function",
              function: {
                name: "start_rest_timer",
                description: "Start a rest countdown timer in seconds between sets.",
                parameters: {
                  type: "object",
                  properties: { seconds: { type: "number" } },
                  required: ["seconds"],
                },
              },
            },
          ],
          tool_choice: "auto",
          temperature: 0.25,
          max_tokens: 900,
        }),
        signal: AbortSignal.timeout(15000),
      });

      if (res.ok) {
        const data = (await res.json()) as {
          choices?: Array<{
            message?: {
              tool_calls?: Array<{ function: { name: string; arguments: string } }>;
            };
          }>;
        };
        const msg = data.choices?.[0]?.message;
        for (const tc of msg?.tool_calls ?? []) {
          const args = JSON.parse(tc.function.arguments || "{}") as Record<string, unknown>;
          if (tc.function.name === "log_set") {
            loggedSetInput = {
              exercise: String(args.exercise || "Working Set"),
              weightKg: Number(args.weight_kg ?? 0),
              reps: Number(args.reps ?? 10),
              rpe: args.rpe ? Number(args.rpe) : undefined,
              painNote: args.pain_note ? String(args.pain_note) : undefined,
            };
            toolUsed = "log_set";
            restSeconds = 90;
          } else if (tc.function.name === "start_rest_timer") {
            restSeconds = Number(args.seconds ?? 90);
            toolUsed = toolUsed ?? "start_rest_timer";
          }
        }
      }
    } catch (err) {
      console.warn("[BlindSpot] 105B workout tool fallback:", err);
    }
  }

  if (!loggedSetInput) {
    const parsed = parseSetFromUtterance(utterance);
    if (parsed) {
      loggedSetInput = parsed;
      toolUsed = "log_set";
      restSeconds = 90;
    }
  }

  let coachReply = "";
  if (hasSarvamKey()) {
    try {
      const actionContext = loggedSetInput
        ? `Logged: ${loggedSetInput.exercise} ${loggedSetInput.weightKg}kg x ${loggedSetInput.reps}${loggedSetInput.painNote ? ` [PAIN REPORTED: ${loggedSetInput.painNote}]` : ""}. 90s rest timer started.`
        : restSeconds
          ? `Started ${restSeconds}s rest timer.`
          : "User asked a workout or form question.";

      const convRes = await fetch(`${SARVAM_BASE}/v2/chat/completions`, {
        method: "POST",
        headers: authHeaders(true),
        body: JSON.stringify({
          model: "sarvam-105b-conversations",
          messages: [
            {
              role: "system",
              content: `You are BlindSpot, a grounded, knowledgeable gym spotter speaking in ${LANG_INSTRUCTION[language]}.
Give a crisp 2-sentence spoken reply (max 34 words, no exclamation marks). If joint pain or tightness was mentioned, prioritize safe load reduction or exercise swap immediately.`,
            },
            {
              role: "user",
              content: `User said: "${utterance}"\nAction taken: ${actionContext}\nSession summary: Push=${summary.byGroup.push}, Pull=${summary.byGroup.pull}, Legs=${summary.byGroup.legs}, Total volume=${summary.totalVolumeKg}kg`,
            },
          ],
          temperature: 0.35,
          max_tokens: 150,
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (convRes.ok) {
        const j = (await convRes.json()) as { choices?: Array<{ message?: { content?: string } }> };
        coachReply = (j.choices?.[0]?.message?.content ?? "").trim();
      }
    } catch {
      // Fallback below
    }
  }

  if (!coachReply) {
    if (loggedSetInput?.painNote) {
      coachReply = `Logged ${loggedSetInput.exercise} at ${loggedSetInput.weightKg}kg for ${loggedSetInput.reps} reps. Drop load by 20 percent or switch to cables while that joint feels tight.`;
    } else if (loggedSetInput) {
      coachReply = `Logged ${loggedSetInput.exercise}, ${loggedSetInput.weightKg}kg for ${loggedSetInput.reps} reps. Your 90 second rest timer is running.`;
    } else {
      coachReply = "State your exercise, weight, and reps to log a set, or ask a form question.";
    }
  }

  return { loggedSetInput, restSeconds, coachReply, toolUsed };
}

/**
 * 9. Front-of-Pack Brand/Product Query Extractor + Indian SKU Fallback Profile
 * Turns messy front-of-pack OCR text (e.g. "KWALITY WALL'S CORNETTO DOUBLE CHOCOLATE 105ml")
 * into a clean product query for live Open Food Facts lookup.
 */
export async function inferProductFromFrontOcr(
  rawOcrText: string
): Promise<{ brand: string; productName: string; searchQuery: string; frontClaims: string[] } | null> {
  if (!rawOcrText.trim()) return null;

  if (!hasSarvamKey()) {
    const firstLine = rawOcrText.split("\n")[0]?.trim() ?? "";
    return firstLine
      ? { brand: "", productName: firstLine, searchQuery: firstLine, frontClaims: [] }
      : null;
  }

  try {
    const res = await fetch(`${SARVAM_BASE}/v2/chat/completions`, {
      method: "POST",
      headers: authHeaders(true),
      body: JSON.stringify({
        model: "sarvam-105b-conversations",
        messages: [
          {
            role: "system",
            content: `You identify packaged food/drink products from messy OCR text read off the front of a packet.
Return ONLY valid JSON:
{
  "brand": "Brand name if visible",
  "productName": "Clean full product name",
  "searchQuery": "Concise 2-4 word product search query for Open Food Facts (e.g. Kwality Walls Cornetto, Amul Vanilla Ice Cream, Oreo Original)",
  "frontClaims": ["any visible health or marketing buzzwords"]
}`,
          },
          { role: "user", content: rawOcrText.slice(0, 1500) },
        ],
        temperature: 0.1,
        max_tokens: 180,
      }),
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) return null;
    const j = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const raw = (j.choices?.[0]?.message?.content ?? "").trim();
    const match = raw.match(/\{[\s\S]*\}/);
    if (!match) return null;
    const p = JSON.parse(match[0]) as {
      brand?: string;
      productName?: string;
      searchQuery?: string;
      frontClaims?: string[];
    };
    const searchQuery = p.searchQuery?.trim() || p.productName?.trim() || "";
    if (!searchQuery) return null;
    return {
      brand: p.brand?.trim() ?? "",
      productName: p.productName?.trim() || searchQuery,
      searchQuery,
      frontClaims: Array.isArray(p.frontClaims) ? p.frontClaims : [],
    };
  } catch {
    return null;
  }
}

/**
 * Last-resort known-brand Indian SKU estimator ONLY when Open Food Facts has no match for a recognized brand/product.
 * Always clearly labeled as an estimate so the user knows to verify the back label.
 */
export async function estimateKnownProductNutrition(
  productName: string,
  brand: string
): Promise<{ rawIngredients: string[]; nutrition: NutritionFacts } | null> {
  if (!hasSarvamKey() || productName.trim().length < 3) return null;
  try {
    const res = await fetch(`${SARVAM_BASE}/v2/chat/completions`, {
      method: "POST",
      headers: authHeaders(true),
      body: JSON.stringify({
        model: "sarvam-105b-conversations",
        messages: [
          {
            role: "system",
            content: `You provide realistic typical Indian market nutrition values per 100g and common ingredients for well-known packaged food/ice cream/snack products when only the front photo was scanned.
Never return 0g sugar for ice cream, sweets, biscuits, or sugary drinks.
Return ONLY valid JSON:
{
  "ingredients": ["ingredient 1", "ingredient 2", ...],
  "serving_size_g": number,
  "calories_per_100g": number,
  "protein_per_100g": number,
  "carbs_per_100g": number,
  "total_sugar_per_100g": number,
  "added_sugar_per_100g": number,
  "saturated_fat_per_100g": number,
  "sodium_mg_per_100g": number,
  "fiber_per_100g": number
}`,
          },
          { role: "user", content: `Product: ${brand ? `${brand} ` : ""}${productName}` },
        ],
        temperature: 0.1,
        max_tokens: 360,
      }),
      signal: AbortSignal.timeout(9000),
    });
    if (!res.ok) return null;
    const j = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const raw = (j.choices?.[0]?.message?.content ?? "").trim();
    const match = raw.match(/\{[\s\S]*\}/);
    if (!match) return null;
    const p = JSON.parse(match[0]) as Record<string, unknown>;
    const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
    const ingredients = Array.isArray(p.ingredients)
      ? p.ingredients.map((x) => String(x).trim()).filter(Boolean)
      : [];
    if (num(p.calories_per_100g) === null && num(p.total_sugar_per_100g) === null) return null;
    return {
      rawIngredients: ingredients,
      nutrition: {
        servingSizeG: num(p.serving_size_g) ?? 100,
        basisLabel: "est. per 100g",
        caloriesPer100g: num(p.calories_per_100g),
        proteinPer100g: num(p.protein_per_100g),
        carbsPer100g: num(p.carbs_per_100g),
        totalSugarPer100g: num(p.total_sugar_per_100g),
        addedSugarPer100g: num(p.added_sugar_per_100g),
        saturatedFatPer100g: num(p.saturated_fat_per_100g),
        sodiumMgPer100g: num(p.sodium_mg_per_100g),
        fiberPer100g: num(p.fiber_per_100g),
      },
    };
  } catch {
    return null;
  }
}
