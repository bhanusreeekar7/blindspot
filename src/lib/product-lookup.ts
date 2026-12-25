import type { NutritionFacts } from "@/types/app";

export interface ProductLookupResult {
  productName: string;
  brand: string;
  frontClaims: string[];
  rawIngredients: string[];
  nutrition: NutritionFacts;
  source: "openfoodfacts" | "product-estimate";
  lookupNote: string;
}

interface OffHit {
  product_name?: string;
  brands?: string[] | string;
  serving_size?: string;
  ingredients_text?: string;
  nutriments?: Record<string, number | string | undefined>;
}

function parseServingGrams(raw?: string): number | null {
  if (!raw) return null;
  const m = raw.match(/(\d+(?:\.\d+)?)\s*(?:g|ml)/i);
  return m ? Number(m[1]) : null;
}

function toSafeNum(val: unknown): number | null {
  if (typeof val === "number" && Number.isFinite(val)) return Number(val.toFixed(1));
  if (typeof val === "string") {
    const n = Number(val);
    if (Number.isFinite(n)) return Number(n.toFixed(1));
  }
  return null;
}

/**
 * Queries Open Food Facts live search API (free, no key, millions of real Indian & global packaged SKUs).
 */
export async function searchOpenFoodFacts(
  query: string
): Promise<ProductLookupResult | null> {
  const cleaned = query
    .replace(/[^\p{L}\p{N}\s'-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (cleaned.length < 2) return null;

  // Try full query first, then progressively broader 3-word and 2-word fallback queries
  const words = cleaned.split(" ").filter((w) => w.length > 1);
  const queries = Array.from(
    new Set(
      [
        cleaned,
        words.slice(0, 4).join(" "),
        words.slice(0, 2).join(" "),
      ].filter((q) => q.length >= 2)
    )
  );

  for (const q of queries) {
    try {
      const url = `https://search.openfoodfacts.org/search?q=${encodeURIComponent(q)}&page_size=6`;
      const res = await fetch(url, {
        headers: {
          "User-Agent": "BlindSpotApp/1.0 (https://github.com/bhanusreeekar7/blindspot)",
        },
        signal: AbortSignal.timeout(7000),
      });
      if (!res.ok) continue;

      const data = (await res.json()) as { hits?: OffHit[] };
      const hits = data.hits ?? [];
      if (hits.length === 0) continue;

      // Pick the richest hit that has nutrition facts or ingredients
      const ranked = [...hits].sort((a, b) => {
        const scoreHit = (h: OffHit) => {
          let s = 0;
          if (h.nutriments?.sugars_100g !== undefined) s += 4;
          if (h.nutriments?.["energy-kcal_100g"] !== undefined) s += 3;
          if (h.ingredients_text && h.ingredients_text.length > 20) s += 4;
          if (h.product_name) s += 1;
          return s;
        };
        return scoreHit(b) - scoreHit(a);
      });

      const best = ranked[0];
      const nut = best.nutriments ?? {};
      const sugars = toSafeNum(nut.sugars_100g);
      const kcal = toSafeNum(nut["energy-kcal_100g"]);
      const ingredientsStr = best.ingredients_text?.trim() ?? "";

      if (sugars === null && kcal === null && ingredientsStr.length < 10) {
        continue;
      }

      const rawBrand = Array.isArray(best.brands)
        ? best.brands.map((b) => b.replace(/^[a-z]{2}:/, "")).join(", ")
        : (best.brands ?? "");

      const sodiumG = toSafeNum(nut.sodium_100g);
      const saltG = toSafeNum(nut.salt_100g);
      const sodiumMg =
        sodiumG !== null
          ? Math.round(sodiumG * 1000)
          : saltG !== null
            ? Math.round(saltG * 400)
            : null;

      const rawIngredients = ingredientsStr
        ? ingredientsStr
            .split(/,|;/)
            .map((s) => s.trim())
            .filter((s) => s.length > 1)
            .slice(0, 28)
        : [];

      return {
        productName: best.product_name?.trim() || cleaned,
        brand: rawBrand,
        frontClaims: [],
        rawIngredients,
        nutrition: {
          servingSizeG: parseServingGrams(best.serving_size) ?? 100,
          basisLabel: "per 100g",
          caloriesPer100g: kcal,
          proteinPer100g: toSafeNum(nut.proteins_100g),
          carbsPer100g: toSafeNum(nut.carbohydrates_100g),
          totalSugarPer100g: sugars,
          addedSugarPer100g: toSafeNum(nut["added-sugars_100g"]),
          saturatedFatPer100g: toSafeNum(nut["saturated-fat_100g"]),
          sodiumMgPer100g: sodiumMg,
          fiberPer100g: toSafeNum(nut.fiber_100g),
        },
        source: "openfoodfacts",
        lookupNote: `Matched "${best.product_name?.trim() || cleaned}" in Open Food Facts`,
      };
    } catch {
      continue;
    }
  }

  return null;
}

/**
 * Optional OpenRouter Free Vision Model识别 (when OPENROUTER_API_KEY is set in .env.local).
 * Reads stylized front-of-pack product logos (ice cream cups, chips, protein bars, drinks) cleanly!
 */
export async function identifyProductWithOpenRouterVision(
  fileBuffer: Buffer,
  mimeType: string
): Promise<{
  productName: string;
  brand: string;
  searchQuery: string;
  frontClaims: string[];
  isFrontOfPack: boolean;
} | null> {
  const apiKey = process.env.OPENROUTER_API_KEY?.trim();
  if (!apiKey || apiKey.startsWith("your_")) return null;

  const base64 = fileBuffer.toString("base64");
  const dataUrl = `data:${mimeType || "image/jpeg"};base64,${base64}`;
  const candidateModels = [
    process.env.OPENROUTER_VISION_MODEL?.trim(),
    "google/gemini-2.0-flash-exp:free",
    "qwen/qwen2.5-vl-72b-instruct:free",
    "meta-llama/llama-3.2-11b-vision-instruct:free",
  ].filter(Boolean) as string[];

  for (const model of candidateModels) {
    try {
      const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          "HTTP-Referer": "https://github.com/bhanusreeekar7/blindspot",
          "X-Title": "BlindSpot",
        },
        body: JSON.stringify({
          model,
          messages: [
            {
              role: "user",
              content: [
                {
                  type: "text",
                  text: `Identify the packaged food or drink shown in this photo (often an Indian brand like Amul, Kwality Wall's, Havmor, Arun, Vadilal, Britannia, Parle, Lay's, Haldiram, Bournvita, Maggi, Sting, Yoga Bar, etc.).
Return ONLY valid JSON:
{
  "brand": "Brand name",
  "productName": "Exact full product name & flavor",
  "searchQuery": "Best 2-4 word search query to look up its nutrition facts (e.g. Kwality Walls Cornetto)",
  "frontClaims": ["any visible marketing claims on the front"],
  "isFrontOfPack": true if showing the front cover/logo rather than the back nutrition table
}`,
                },
                { type: "image_url", image_url: { url: dataUrl } },
              ],
            },
          ],
          temperature: 0.1,
          max_tokens: 260,
        }),
        signal: AbortSignal.timeout(12000),
      });

      if (!res.ok) continue;
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const raw = (data.choices?.[0]?.message?.content ?? "").trim();
      const match = raw.match(/\{[\s\S]*\}/);
      if (!match) continue;
      const parsed = JSON.parse(match[0]) as {
        brand?: string;
        productName?: string;
        searchQuery?: string;
        frontClaims?: string[];
        isFrontOfPack?: boolean;
      };

      if (parsed.productName || parsed.searchQuery) {
        return {
          brand: parsed.brand?.trim() ?? "",
          productName: parsed.productName?.trim() || parsed.searchQuery?.trim() || "",
          searchQuery:
            parsed.searchQuery?.trim() ||
            `${parsed.brand ?? ""} ${parsed.productName ?? ""}`.trim(),
          frontClaims: Array.isArray(parsed.frontClaims) ? parsed.frontClaims : [],
          isFrontOfPack: Boolean(parsed.isFrontOfPack),
        };
      }
    } catch {
      continue;
    }
  }

  return null;
}
