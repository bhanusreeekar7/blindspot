export type SupportedLanguage = "en-IN" | "te-IN" | "hi-IN" | "kn-IN" | "ta-IN";

export type HealthGoal =
  | "gym_cut"
  | "muscle_gain"
  | "diabetic_parent"
  | "clean_daily";

export interface NutritionFacts {
  servingSizeG: number | null;
  basisLabel: string; // e.g., "per 100g", "per 100ml", "per serving (60g)"
  caloriesPer100g: number | null;
  proteinPer100g: number | null;
  carbsPer100g: number | null;
  totalSugarPer100g: number | null;
  addedSugarPer100g: number | null;
  saturatedFatPer100g: number | null;
  sodiumMgPer100g: number | null;
  fiberPer100g: number | null;
}

export interface BlindSpotFlag {
  id: string;
  title: string;
  matchedTerm: string;
  severity: "high" | "medium" | "info";
  category: "hidden_sugar" | "additive" | "oil" | "macro_trap" | "sodium";
  explanation: string;
  code?: string;
}

export interface PrismFoodScores {
  marketingMisleading: number;
  bloodSugarSpike: number;
  ultraProcessed: number;
  fitsGoal: number;
  source: "prism" | "heuristic";
  latencyMs: number;
}

export interface FoodSwap {
  name: string;
  whyBetter: string;
  approxPriceInr: string;
}

export interface FoodScanResult {
  id: string;
  productName: string;
  frontClaims: string[];
  rawIngredients: string[];
  rawOcrText?: string;
  unreadableLabel?: boolean;
  nutrition: NutritionFacts;
  score: number | null; // null if label could not be read reliably
  verdict: "clean" | "caution" | "avoid" | "unreadable";
  sugarGramsUsed: number | null; // explicit sugar grams detected (never faked as 0)
  sugarCubesPer100g: number | null;
  whoSugarPct: number | null;
  proteinCaloriePct: number | null;
  treadmillMinsToBurn: number | null;
  flags: BlindSpotFlag[];
  prism: PrismFoodScores;
  swaps: FoodSwap[];
  spokenVerdict: string;
  spokenAudioBase64?: string;
  goalUsed: HealthGoal;
  language: SupportedLanguage;
  extractionSource:
    | "document-ai-parse"
    | "openfoodfacts"
    | "product-estimate"
    | "sample-label";
  matchedBrand?: string;
  lookupNote?: string;
  decision?: "skipped" | "swapped" | "kept";
  createdAt: number;
}

export type MuscleGroup = "push" | "pull" | "legs" | "core" | "cardio";

export interface WorkoutSet {
  id: string;
  exercise: string;
  muscleGroup: MuscleGroup;
  weightKg: number;
  reps: number;
  rpe?: number;
  painNote?: string;
  volumeKg: number;
  loggedAt: number;
}

export interface WorkoutBlindSpot {
  id: string;
  severity: "high" | "medium" | "good";
  title: string;
  detail: string;
  fixAction: string;
}

export interface WorkoutPrismCheck {
  injuryRisk: number;
  fatigueHigh: number;
  progressiveOverload: number;
  source: "prism" | "heuristic";
  latencyMs: number;
}

export interface WorkoutCoachMessage {
  id: string;
  role: "user" | "coach";
  text: string;
  audioBase64?: string;
  toolUsed?: string;
  timestamp: number;
}

export interface LiveHubState {
  revision: number;
  goal: HealthGoal;
  language: SupportedLanguage;
  activeScan: FoodScanResult | null;
  workoutSets: WorkoutSet[];
  restTimerSeconds: number;
  restTimerStartedAt: number | null;
  lastToolEvent: {
    tool: string;
    detail: string;
    latencyMs: number;
    ts: number;
  } | null;
}
