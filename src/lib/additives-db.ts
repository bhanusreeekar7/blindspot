import type {
  BlindSpotFlag,
  FoodSwap,
  HealthGoal,
  NutritionFacts,
} from "@/types/app";

interface AdditiveEntry {
  id: string;
  patterns: string[];
  title: string;
  code?: string;
  severity: "high" | "medium" | "info";
  category: BlindSpotFlag["category"];
  explanation: string;
}

const ADDITIVE_RULES: AdditiveEntry[] = [
  {
    id: "maltodextrin",
    patterns: ["maltodextrin", "malto dextrin"],
    title: "Hidden glycemic spike (Maltodextrin)",
    severity: "high",
    category: "hidden_sugar",
    explanation:
      "Glycemic index is ~105–130, raising blood sugar faster than table sugar even on low-sugar claims.",
  },
  {
    id: "liquid-glucose",
    patterns: [
      "liquid glucose",
      "glucose syrup",
      "corn syrup",
      "invert sugar",
      "invert syrup",
      "glucose-fructose",
      "hfcs",
      "dextrose",
      "fructose syrup",
    ],
    title: "Refined liquid sugar alias",
    severity: "high",
    category: "hidden_sugar",
    explanation:
      "Industrial liquid sugar used to boost sweetness and shelf life while causing a rapid insulin spike.",
  },
  {
    id: "palm-oil",
    patterns: [
      "palmolein",
      "palm oil",
      "edible vegetable oil (palm)",
      "refined palm",
      "frozen dessert",
    ],
    title: "Refined palm or vegetable oil base",
    severity: "high",
    category: "oil",
    explanation:
      "Cheap high-saturated-fat vegetable oil (common in Indian frozen desserts and snacks instead of real dairy cream).",
  },
  {
    id: "hydrogenated-fat",
    patterns: [
      "hydrogenated vegetable",
      "partially hydrogenated",
      "vanaspati",
      "interesterified",
    ],
    title: "Hydrogenated or interesterified fat",
    severity: "high",
    category: "oil",
    explanation:
      "Industrial hardened fats that behave like trans fats and negatively affect heart health.",
  },
  {
    id: "maida",
    patterns: ["refined wheat flour", "maida"],
    title: "Refined wheat flour (Maida)",
    severity: "medium",
    category: "macro_trap",
    explanation:
      "Stripped of fiber and bran, digesting quickly into glucose even inside multigrain or oats claims.",
  },
  {
    id: "ins-621",
    patterns: ["ins 621", "e621", "e 621", "monosodium glutamate", "(621)"],
    title: "Flavor enhancer (MSG)",
    code: "INS 621",
    severity: "medium",
    category: "additive",
    explanation: "Engineered flavor enhancer that encourages overeating in packaged savory foods.",
  },
  {
    id: "ins-627-631",
    patterns: [
      "ins 627",
      "ins 631",
      "ins 635",
      "e627",
      "e631",
      "e635",
      "disodium guanylate",
      "disodium inosinate",
    ],
    title: "Synthetic flavor boosters",
    code: "INS 627/631",
    severity: "medium",
    category: "additive",
    explanation: "Nucleotide flavor enhancers paired with high salt in ultra-processed snacks.",
  },
  {
    id: "ins-150d",
    patterns: [
      "ins 150d",
      "ins 150c",
      "e150d",
      "e150c",
      "150d",
      "150c",
      "caramel colour",
      "caramel color",
      "sulphite ammonia caramel",
    ],
    title: "Industrial caramel color",
    code: "INS 150d",
    severity: "medium",
    category: "additive",
    explanation: "Ammonia-process coloring used in colas, malts, sauces, and chocolate desserts.",
  },
  {
    id: "synthetic-dyes",
    patterns: [
      "ins 102",
      "e102",
      "tartrazine",
      "ins 110",
      "e110",
      "sunset yellow",
      "ins 122",
      "e122",
      "carmoisine",
      "ins 124",
      "e124",
      "ponceau",
      "ins 129",
      "e129",
      "allura red",
      "ins 133",
      "e133",
      "brilliant blue",
    ],
    title: "Synthetic food dye",
    code: "INS 102/110",
    severity: "high",
    category: "additive",
    explanation: "Artificial dye with zero nutritional value and hyperactivity warnings in the EU.",
  },
  {
    id: "ins-211",
    patterns: [
      "ins 211",
      "e211",
      "sodium benzoate",
      "potassium sorbate",
      "ins 202",
      "e202",
    ],
    title: "Chemical preservative",
    code: "INS 211/202",
    severity: "medium",
    category: "additive",
    explanation: "Synthetic shelf-life preservative common in bottled drinks, syrups, and sauces.",
  },
  {
    id: "ins-319-320",
    patterns: ["ins 319", "e319", "tbhq", "ins 320", "e320", "bha", "ins 321", "e321", "bht"],
    title: "Synthetic antioxidant (TBHQ / BHA)",
    code: "INS 319/320",
    severity: "high",
    category: "additive",
    explanation: "Petroleum-derived preservative added to fried oils to prevent rancidity.",
  },
  {
    id: "emulsifiers",
    patterns: [
      "ins 471",
      "e471",
      "ins 472",
      "e472",
      "ins 476",
      "e476",
      "pgpr",
      "ins 412",
      "e412",
      "ins 407",
      "e407",
      "carrageenan",
      "ins 415",
      "e415",
      "ins 322",
      "e322",
      "emulsifier",
    ],
    title: "Industrial emulsifiers and stabilizers",
    code: "INS 471/407",
    severity: "info",
    category: "additive",
    explanation: "Standard marker of ultra-processed formulations engineered for texture and shelf life.",
  },
  {
    id: "artificial-sweeteners",
    patterns: ["ins 950", "acesulfame", "ins 951", "aspartame", "ins 955", "sucralose"],
    title: "Artificial sweetener",
    code: "INS 950/955",
    severity: "info",
    category: "additive",
    explanation: "Non-nutritive sweetener; lowers sugar calories but heavy daily intake can upset digestion.",
  },
];

export interface DeterministicFoodAnalysis {
  unreadableLabel: boolean;
  score: number | null;
  verdict: "clean" | "caution" | "avoid" | "unreadable";
  sugarGramsUsed: number | null;
  sugarCubesPer100g: number | null;
  whoSugarPct: number | null;
  proteinCaloriePct: number | null;
  treadmillMinsToBurn: number | null;
  flags: BlindSpotFlag[];
  defaultSwaps: FoodSwap[];
}

export function analyzeFoodDeterministically(
  rawIngredients: string[],
  nutrition: NutritionFacts,
  frontClaims: string[],
  goal: HealthGoal
): DeterministicFoodAnalysis {
  const joined = rawIngredients.join(", ").toLowerCase();

  // Honesty check: did we actually extract ANY nutrition numbers or ingredients?
  const hasAnyNutrition =
    nutrition.caloriesPer100g !== null ||
    nutrition.totalSugarPer100g !== null ||
    nutrition.addedSugarPer100g !== null ||
    nutrition.proteinPer100g !== null ||
    nutrition.carbsPer100g !== null;

  const hasAnyIngredients = rawIngredients.length > 0;

  const defaultSwaps = getDefaultSwaps(goal);

  if (!hasAnyNutrition && !hasAnyIngredients) {
    return {
      unreadableLabel: true,
      score: null,
      verdict: "unreadable",
      sugarGramsUsed: null,
      sugarCubesPer100g: null,
      whoSugarPct: null,
      proteinCaloriePct: null,
      treadmillMinsToBurn: null,
      flags: [],
      defaultSwaps,
    };
  }

  const flags: BlindSpotFlag[] = [];
  let penalty = 0;

  // 1. Scan ingredients against real FSSAI/INS & hidden sugar rules
  for (const rule of ADDITIVE_RULES) {
    const matched = rule.patterns.find((p) => joined.includes(p));
    if (matched) {
      flags.push({
        id: rule.id,
        title: rule.title,
        matchedTerm: matched,
        severity: rule.severity,
        category: rule.category,
        code: rule.code,
        explanation: rule.explanation,
      });

      if (rule.severity === "high") {
        penalty += goal === "diabetic_parent" && rule.category === "hidden_sugar" ? 28 : 18;
      } else if (rule.severity === "medium") {
        penalty += 10;
      } else {
        penalty += 4;
      }
    }
  }

  // 2. Deterministic Sugar Math — NEVER fake null as 0!
  // Prefer the higher of totalSugar or addedSugar when both exist so an ice cream with 30g total sugar & 26g added sugar reflects true sugar load
  let sugarGramsUsed: number | null = null;
  if (nutrition.totalSugarPer100g !== null && nutrition.addedSugarPer100g !== null) {
    sugarGramsUsed = Math.max(nutrition.totalSugarPer100g, nutrition.addedSugarPer100g);
  } else if (nutrition.addedSugarPer100g !== null) {
    sugarGramsUsed = nutrition.addedSugarPer100g;
  } else if (nutrition.totalSugarPer100g !== null) {
    sugarGramsUsed = nutrition.totalSugarPer100g;
  }

  const sugarCubesPer100g =
    sugarGramsUsed !== null ? Number((sugarGramsUsed / 4).toFixed(1)) : null;
  const whoSugarPct =
    sugarGramsUsed !== null ? Math.round((sugarGramsUsed / 25) * 100) : null;

  if (sugarGramsUsed !== null) {
    if (sugarGramsUsed >= 15) {
      flags.unshift({
        id: "high-sugar-load",
        title: `High sugar load (${sugarGramsUsed}g ${nutrition.basisLabel} = ${sugarCubesPer100g} tsp)`,
        matchedTerm: `${sugarGramsUsed}g sugar`,
        severity: "high",
        category: "hidden_sugar",
        explanation: `Reaches ${whoSugarPct}% of the WHO 25g daily added sugar cap.`,
      });
      penalty += goal === "diabetic_parent" ? 40 : goal === "gym_cut" ? 32 : 26;
    } else if (sugarGramsUsed >= 8) {
      flags.push({
        id: "moderate-sugar",
        title: `Moderate sugar (${sugarGramsUsed}g ${nutrition.basisLabel} = ${sugarCubesPer100g} tsp)`,
        matchedTerm: `${sugarGramsUsed}g sugar`,
        severity: goal === "diabetic_parent" ? "high" : "medium",
        category: "hidden_sugar",
        explanation: `Reaches ${whoSugarPct}% of the WHO 25g daily sugar limit.`,
      });
      penalty += goal === "diabetic_parent" ? 24 : 14;
    }
  } else if (/\bsugar\b|\bsucrose\b|\bjaggery\b/.test(joined)) {
    // Sugar was listed in ingredients even though the nutrition table number wasn't visible on photo!
    flags.unshift({
      id: "sugar-in-ingredients",
      title: "Sugar listed in ingredients (grams not visible)",
      matchedTerm: "sugar",
      severity: "high",
      category: "hidden_sugar",
      explanation:
        "Sugar appears in the ingredient list, but the nutrition table was not readable in this photo. Rescan the nutrition table for exact grams.",
    });
    penalty += goal === "diabetic_parent" ? 28 : 20;
  }

  // 3. Deterministic Sodium Check
  if (nutrition.sodiumMgPer100g !== null && nutrition.sodiumMgPer100g >= 600) {
    flags.push({
      id: "high-sodium",
      title: `High sodium (${nutrition.sodiumMgPer100g}mg ${nutrition.basisLabel})`,
      matchedTerm: `${nutrition.sodiumMgPer100g}mg sodium`,
      severity: nutrition.sodiumMgPer100g >= 900 ? "high" : "medium",
      category: "sodium",
      explanation: "Exceeds the 600mg/100g high-sodium threshold, increasing water retention and blood pressure load.",
    });
    penalty += nutrition.sodiumMgPer100g >= 900 ? 18 : 10;
  }

  // 4. Deterministic Gym Protein-to-Calorie Ratio
  let proteinCaloriePct: number | null = null;
  if (
    nutrition.proteinPer100g !== null &&
    nutrition.caloriesPer100g !== null &&
    nutrition.caloriesPer100g > 0
  ) {
    proteinCaloriePct = Math.round(
      ((nutrition.proteinPer100g * 4) / nutrition.caloriesPer100g) * 100
    );

    const claimsProtein = frontClaims.some((c) => c.toLowerCase().includes("protein"));
    if (claimsProtein && proteinCaloriePct < 20) {
      flags.unshift({
        id: "fake-protein-claim",
        title: `Protein claim mismatch (only ${proteinCaloriePct}% calories from protein)`,
        matchedTerm: "High Protein claim",
        severity: "high",
        category: "macro_trap",
        explanation:
          "True high-protein gym foods provide at least 25–30% of calories from protein.",
      });
      penalty += goal === "gym_cut" || goal === "muscle_gain" ? 20 : 12;
    } else if ((goal === "gym_cut" || goal === "muscle_gain") && proteinCaloriePct >= 28) {
      penalty = Math.max(0, penalty - 14);
    }
  }

  // 5. Saturated Fat check (especially relevant for ice creams & fried snacks)
  if (nutrition.saturatedFatPer100g !== null && nutrition.saturatedFatPer100g >= 6) {
    flags.push({
      id: "high-sat-fat",
      title: `High saturated fat (${nutrition.saturatedFatPer100g}g ${nutrition.basisLabel})`,
      matchedTerm: `${nutrition.saturatedFatPer100g}g saturated fat`,
      severity: nutrition.saturatedFatPer100g >= 10 ? "high" : "medium",
      category: "oil",
      explanation: "Dense saturated fat raises daily calorie load quickly during a fat-loss cut.",
    });
    penalty += nutrition.saturatedFatPer100g >= 10 ? 16 : 8;
  }

  // 6. Deterministic Workout Burn Equivalent
  let treadmillMinsToBurn: number | null = null;
  if (nutrition.caloriesPer100g !== null && nutrition.caloriesPer100g > 0) {
    const servingKcal =
      (nutrition.caloriesPer100g * (nutrition.servingSizeG ?? 100)) / 100;
    treadmillMinsToBurn = Math.max(1, Math.round(servingKcal / 9.5));
  }

  if (nutrition.fiberPer100g !== null && nutrition.fiberPer100g >= 6) {
    penalty = Math.max(0, penalty - 8);
  }

  const score = Math.max(4, Math.min(98, Math.round(100 - penalty)));
  const verdict: "clean" | "caution" | "avoid" =
    score >= 70 ? "clean" : score >= 42 ? "caution" : "avoid";

  return {
    unreadableLabel: false,
    score,
    verdict,
    sugarGramsUsed,
    sugarCubesPer100g,
    whoSugarPct,
    proteinCaloriePct,
    treadmillMinsToBurn,
    flags,
    defaultSwaps,
  };
}

function getDefaultSwaps(goal: HealthGoal): FoodSwap[] {
  if (goal === "gym_cut" || goal === "muscle_gain") {
    return [
      {
        name: "100g Roasted Chana + 2 Boiled Eggs or 100g Paneer",
        whyBetter: "22g+ real protein, zero palm oil, under 2g sugar",
        approxPriceInr: "₹35",
      },
      {
        name: "Unsweetened Greek Curd + Roasted Peanuts",
        whyBetter: "High satiety protein and probiotics, no added emulsifiers",
        approxPriceInr: "₹45",
      },
    ];
  }
  if (goal === "diabetic_parent") {
    return [
      {
        name: "Roasted Makhana + Unsalted Almonds",
        whyBetter: "Low glycemic index, zero maltodextrin or refined sugar",
        approxPriceInr: "₹40",
      },
      {
        name: "Unsweetened Sattu Drink with Lemon & Jeera",
        whyBetter: "Slow-release plant protein and fiber, steady blood glucose",
        approxPriceInr: "₹20",
      },
    ];
  }
  return [
    {
      name: "Whole Roasted Peanuts or Chana Jor",
      whyBetter: "Single whole ingredient without refined palm oil or flavor enhancers",
      approxPriceInr: "₹25",
    },
    {
      name: "Fresh Fruit + Handful of Walnuts",
      whyBetter: "Natural fiber slows sugar absorption with zero industrial additives",
      approxPriceInr: "₹40",
    },
  ];
}

export interface SamplePacketInput {
  id: string;
  chipLabel: string;
  productName: string;
  frontClaims: string[];
  rawIngredients: string[];
  nutrition: NutritionFacts;
}

export const SAMPLE_REAL_LABELS: SamplePacketInput[] = [
  {
    id: "ice-cream",
    chipLabel: "Choco Fudge Ice Cream",
    productName: "Choco Fudge Frozen Dessert",
    frontClaims: ["Rich Chocolate", "Creamy Delight"],
    rawIngredients: [
      "Water",
      "Sugar (26%)",
      "Edible Vegetable Oil (Palmolein)",
      "Milk Solids",
      "Liquid Glucose",
      "Cocoa Solids",
      "Emulsifier (INS 471)",
      "Stabilizers (INS 412, INS 407)",
      "Caramel Colour (INS 150d)",
    ],
    nutrition: {
      servingSizeG: 100,
      basisLabel: "per 100g",
      caloriesPer100g: 245,
      proteinPer100g: 3.4,
      carbsPer100g: 34.2,
      totalSugarPer100g: 30.0,
      addedSugarPer100g: 26.5,
      saturatedFatPer100g: 7.8,
      sodiumMgPer100g: 85,
      fiberPer100g: 0.9,
    },
  },
  {
    id: "protein-bar",
    chipLabel: "Protein Snack Bar",
    productName: "Crunchy Choco-Peanut Protein Bar",
    frontClaims: ["High Protein", "Gym Fuel", "No Trans Fat"],
    rawIngredients: [
      "Roasted Peanuts",
      "Soy Protein Isolate",
      "Liquid Glucose",
      "Invert Sugar Syrup",
      "Refined Palmolein Oil",
      "Maltodextrin",
      "Cocoa Solids",
      "Emulsifier (INS 476)",
      "Antioxidant (INS 319 TBHQ)",
    ],
    nutrition: {
      servingSizeG: 50,
      basisLabel: "per 100g",
      caloriesPer100g: 468,
      proteinPer100g: 16.0,
      carbsPer100g: 54.0,
      totalSugarPer100g: 26.5,
      addedSugarPer100g: 22.0,
      saturatedFatPer100g: 9.4,
      sodiumMgPer100g: 280,
      fiberPer100g: 3.5,
    },
  },
  {
    id: "instant-noodles",
    chipLabel: "Masala Noodles",
    productName: "2-Minute Masala Noodles",
    frontClaims: ["Goodness of Iron", "Real Spices"],
    rawIngredients: [
      "Refined Wheat Flour (Maida)",
      "Refined Palm Oil",
      "Iodised Salt",
      "Sugar",
      "Flavour Enhancers (INS 627, INS 631, INS 621)",
      "Caramel Colour (INS 150d)",
    ],
    nutrition: {
      servingSizeG: 70,
      basisLabel: "per 100g",
      caloriesPer100g: 427,
      proteinPer100g: 8.2,
      carbsPer100g: 63.5,
      totalSugarPer100g: 2.2,
      addedSugarPer100g: 1.8,
      saturatedFatPer100g: 7.4,
      sodiumMgPer100g: 1180,
      fiberPer100g: 3.6,
    },
  },
  {
    id: "clean-whey",
    chipLabel: "Raw Whey Isolate",
    productName: "Raw Whey Isolate (Unflavoured)",
    frontClaims: ["27g Protein per Scoop", "Zero Added Sugar"],
    rawIngredients: ["Whey Protein Isolate (99%)", "Sunflower Lecithin"],
    nutrition: {
      servingSizeG: 30,
      basisLabel: "per 100g",
      caloriesPer100g: 375,
      proteinPer100g: 88.0,
      carbsPer100g: 3.0,
      totalSugarPer100g: 1.0,
      addedSugarPer100g: 0,
      saturatedFatPer100g: 0.6,
      sodiumMgPer100g: 160,
      fiberPer100g: 0,
    },
  },
];
