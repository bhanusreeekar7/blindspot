export type NodeCategory =
  | "client"
  | "compute"
  | "cache"
  | "database"
  | "security"
  | "network"
  | "biology"
  | "concept";

export type NodeRuntimeStatus = "latent" | "verified" | "fault" | "resolved";

export interface BlueprintNode {
  id: string;
  label: string;
  sublabel: string;
  category: NodeCategory;
  position: { x: number; y: number };
  starter?: boolean;
  /** Keywords that hint the learner explained this node (used in deterministic & demo fallback). */
  keywords: string[];
}

export interface BlueprintEdge {
  id: string;
  source: string;
  target: string;
  label: string;
  starter?: boolean;
  /** Edge becomes active once both endpoints are revealed, or explicitly unlocked. */
  faultOnly?: boolean;
}

export interface FaultScenario {
  id: string;
  nodeId: string;
  code: string;
  title: string;
  bannerText: string;
  leakingEdgeId?: string;
  /** Hinglish challenge line the Voice Agent says when injecting this fault. */
  coachChallengeHinglish: string;
  /** English challenge line. */
  coachChallengeEnglish: string;
  /** Acceptable fix concepts for deterministic verification & Feynman Gate. */
  validFixKeywords: string[];
  /** Weak/hand-wavy answers that should be pushed back on (Feynman Gate). */
  weakFixKeywords: string[];
  weakFixPushback: string;
  resolvedLabel: string;
  rubricId: string;
}

export interface RubricCriterion {
  id: string;
  label: string;
  shortLabel: string;
  prismInstruction: string;
  keywords: string[];
}

export interface DemoStep {
  label: string;
  utterance: string;
  language: SupportedLanguage;
}

export interface TopicPack {
  id: string;
  title: string;
  domain: string;
  difficulty: "Core" | "Intermediate" | "Custom PDF";
  tagline: string;
  promptHint: string;
  sourceType: "preset" | "pdf";
  nodes: BlueprintNode[];
  edges: BlueprintEdge[];
  faults: FaultScenario[];
  rubric: RubricCriterion[];
  demoSteps: DemoStep[];
}

export type SupportedLanguage = "hi-IN" | "en-IN" | "ta-IN" | "te-IN";

export interface NodeRuntimeState {
  status: NodeRuntimeStatus;
  activeFaultId?: string;
  faultCode?: string;
  faultBanner?: string;
  resolvedLabel?: string;
  updatedAt: number;
}

export interface RubricScore {
  id: string;
  label: string;
  shortLabel: string;
  probability: number; // 0..1 calibrated via Sarvam Prism
  source: "prism" | "heuristic" | "initial";
  latencyMs?: number;
  updatedAt: number;
}

export interface TranscriptEntry {
  id: string;
  role: "learner" | "coach" | "system";
  text: string;
  language?: SupportedLanguage;
  timestamp: number;
  audioBase64?: string;
}

export interface ToolEventEntry {
  id: string;
  tool: "reveal_step" | "inject_fault" | "resolve_fault" | "prism_score" | "document_compile";
  args: Record<string, string>;
  outcome: "ok" | "rejected" | "async";
  detail: string;
  latencyMs: number;
  timestamp: number;
}

export interface BlindSpotReport {
  overallMastery: number; // 0..100
  grade: "S" | "A" | "B" | "C";
  summary: string;
  blindSpotsCaught: string[];
  blindSpotsResolved: string[];
  revisionBullets: string[];
  nextChallenge: string;
  generatedBy: "sarvam-105b" | "heuristic";
  generatedAt: number;
}

export interface SessionState {
  id: string;
  pack: TopicPack;
  revision: number;
  language: SupportedLanguage;
  status: "idle" | "active" | "completed";
  startedAt: number | null;
  maxDurationSec: number;
  nodeStates: Record<string, NodeRuntimeState>;
  activeEdges: string[];
  leakingEdges: string[];
  rubricScores: Record<string, RubricScore>;
  transcript: TranscriptEntry[];
  toolEvents: ToolEventEntry[];
  report: BlindSpotReport | null;
}

export interface SSEPayload {
  type: "snapshot" | "heartbeat";
  revision: number;
  session?: SessionState;
  ts: number;
}
