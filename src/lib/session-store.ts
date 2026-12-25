import { randomUUID } from "crypto";
import type {
  BlindSpotReport,
  NodeRuntimeState,
  RubricScore,
  SessionState,
  SSEPayload,
  SupportedLanguage,
  ToolEventEntry,
  TopicPack,
  TranscriptEntry,
} from "@/types/blindspot";
import { getPresetPack, PRESET_PACKS } from "@/lib/packs";

type Subscriber = (payload: SSEPayload) => void;

interface GlobalStore {
  sessions: Map<string, SessionState>;
  customPacks: Map<string, TopicPack>;
  subscribers: Map<string, Set<Subscriber>>;
  dailyVoiceMinutesUsed: number;
  dailyBudgetCapInr: number;
}

const globalForBlindSpot = globalThis as unknown as {
  __blindSpotStore?: GlobalStore;
};

function getStore(): GlobalStore {
  if (!globalForBlindSpot.__blindSpotStore) {
    globalForBlindSpot.__blindSpotStore = {
      sessions: new Map(),
      customPacks: new Map(),
      subscribers: new Map(),
      dailyVoiceMinutesUsed: 0,
      dailyBudgetCapInr: Number(process.env.BLINDSPOT_DAILY_CAP_INR ?? 350),
    };
  }
  return globalForBlindSpot.__blindSpotStore;
}

export function registerCustomPack(pack: TopicPack): TopicPack {
  getStore().customPacks.set(pack.id, pack);
  return pack;
}

export function getAnyPack(packId: string): TopicPack | undefined {
  return getPresetPack(packId) ?? getStore().customPacks.get(packId);
}

export function listAllPacks(): TopicPack[] {
  return [...PRESET_PACKS, ...Array.from(getStore().customPacks.values())];
}

export function createSession(
  packIdOrPack: string | TopicPack,
  language: SupportedLanguage = "hi-IN"
): SessionState {
  const pack =
    typeof packIdOrPack === "string"
      ? getAnyPack(packIdOrPack) ?? PRESET_PACKS[0]
      : packIdOrPack;

  const now = Date.now();
  const nodeStates: Record<string, NodeRuntimeState> = {};
  for (const node of pack.nodes) {
    nodeStates[node.id] = {
      status: node.starter ? "verified" : "latent",
      updatedAt: now,
    };
  }

  const activeEdges = pack.edges.filter((e) => e.starter).map((e) => e.id);
  const rubricScores: Record<string, RubricScore> = {};
  for (const item of pack.rubric) {
    rubricScores[item.id] = {
      id: item.id,
      label: item.label,
      shortLabel: item.shortLabel,
      probability: 0.08,
      source: "initial",
      updatedAt: now,
    };
  }

  const session: SessionState = {
    id: randomUUID().slice(0, 12),
    pack,
    revision: 1,
    language,
    status: "idle",
    startedAt: null,
    maxDurationSec: Number(process.env.BLINDSPOT_MAX_SESSION_SEC ?? 90),
    nodeStates,
    activeEdges,
    leakingEdges: [],
    rubricScores,
    transcript: [
      {
        id: randomUUID().slice(0, 8),
        role: "coach",
        text:
          language === "hi-IN"
            ? `Chalo shuru karte hain! "${pack.title}" ko apne words mein samjhao — jaise mujhe first time sikha rahe ho. ${pack.promptHint}`
            : `Let's run a live Feynman stress-test on "${pack.title}". Explain it out loud in your own words — ${pack.promptHint}`,
        language,
        timestamp: now,
      },
    ],
    toolEvents: [],
    report: null,
  };

  getStore().sessions.set(session.id, session);
  return session;
}

export function getSession(sessionId: string): SessionState | undefined {
  return getStore().sessions.get(sessionId);
}

export function getLatestSession(): SessionState | undefined {
  const values = Array.from(getStore().sessions.values());
  return values.length > 0 ? values[values.length - 1] : undefined;
}

export function subscribeSession(sessionId: string, fn: Subscriber): () => void {
  const store = getStore();
  let set = store.subscribers.get(sessionId);
  if (!set) {
    set = new Set();
    store.subscribers.set(sessionId, set);
  }
  set.add(fn);
  return () => {
    set?.delete(fn);
    if (set && set.size === 0) {
      store.subscribers.delete(sessionId);
    }
  };
}

export function broadcastSession(session: SessionState): void {
  session.revision += 1;
  const subs = getStore().subscribers.get(session.id);
  if (!subs || subs.size === 0) return;
  const payload: SSEPayload = {
    type: "snapshot",
    revision: session.revision,
    session,
    ts: Date.now(),
  };
  for (const fn of subs) {
    try {
      fn(payload);
    } catch {
      // Ignore closed stream subscriber
    }
  }
}

export function markSessionActive(session: SessionState): void {
  if (session.status === "idle") {
    session.status = "active";
    session.startedAt = Date.now();
  }
}

export function appendTranscript(
  session: SessionState,
  entry: Omit<TranscriptEntry, "id" | "timestamp">
): TranscriptEntry {
  const item: TranscriptEntry = {
    ...entry,
    id: randomUUID().slice(0, 8),
    timestamp: Date.now(),
  };
  session.transcript.push(item);
  return item;
}

export function appendToolEvent(
  session: SessionState,
  event: Omit<ToolEventEntry, "id" | "timestamp">
): ToolEventEntry {
  const item: ToolEventEntry = {
    ...event,
    id: randomUUID().slice(0, 8),
    timestamp: Date.now(),
  };
  session.toolEvents.unshift(item);
  if (session.toolEvents.length > 24) {
    session.toolEvents.length = 24;
  }
  return item;
}

function syncUnlockedEdges(session: SessionState): void {
  const active = new Set(session.activeEdges);
  for (const edge of session.pack.edges) {
    const src = session.nodeStates[edge.source];
    const tgt = session.nodeStates[edge.target];
    if (src && tgt && src.status !== "latent" && tgt.status !== "latent") {
      active.add(edge.id);
    }
  }
  session.activeEdges = Array.from(active);
}

/**
 * Deterministic <5ms tool execution for Samvaad HTTPS webhooks & live engine.
 */
export function executeRevealStep(
  session: SessionState,
  nodeId: string,
  note?: string
): { ok: boolean; message: string; latencyMs: number } {
  const t0 = performance.now();
  markSessionActive(session);

  const blueprintNode = session.pack.nodes.find((n) => n.id === nodeId);
  if (!blueprintNode) {
    const latencyMs = Math.max(1, Math.round(performance.now() - t0));
    appendToolEvent(session, {
      tool: "reveal_step",
      args: { node_id: nodeId },
      outcome: "rejected",
      detail: `Unknown node_id "${nodeId}". Valid: ${session.pack.nodes.map((n) => n.id).join(", ")}`,
      latencyMs,
    });
    broadcastSession(session);
    return {
      ok: false,
      message: `Invalid node_id "${nodeId}".`,
      latencyMs,
    };
  }

  const current = session.nodeStates[nodeId];
  if (current?.status !== "fault") {
    session.nodeStates[nodeId] = {
      status: "verified",
      resolvedLabel: note ?? current?.resolvedLabel,
      updatedAt: Date.now(),
    };
  }

  syncUnlockedEdges(session);
  const latencyMs = Math.max(1, Math.round(performance.now() - t0));

  appendToolEvent(session, {
    tool: "reveal_step",
    args: { node_id: nodeId },
    outcome: "ok",
    detail: `Verified "${blueprintNode.label}" on canvas`,
    latencyMs,
  });

  broadcastSession(session);
  return {
    ok: true,
    message: `Node "${blueprintNode.label}" (${nodeId}) is now verified on screen.`,
    latencyMs,
  };
}

export function executeInjectFault(
  session: SessionState,
  nodeId: string,
  faultId?: string
): { ok: boolean; message: string; challenge: string; latencyMs: number } {
  const t0 = performance.now();
  markSessionActive(session);

  const fault =
    session.pack.faults.find((f) => f.id === faultId) ??
    session.pack.faults.find((f) => f.nodeId === nodeId) ??
    session.pack.faults[0];

  if (!fault) {
    const latencyMs = Math.max(1, Math.round(performance.now() - t0));
    return {
      ok: false,
      message: "No fault defined for this pack.",
      challenge: "",
      latencyMs,
    };
  }

  // Ensure the fault node itself is visible first
  session.nodeStates[fault.nodeId] = {
    status: "fault",
    activeFaultId: fault.id,
    faultCode: fault.code,
    faultBanner: fault.bannerText,
    updatedAt: Date.now(),
  };

  syncUnlockedEdges(session);

  if (fault.leakingEdgeId && !session.leakingEdges.includes(fault.leakingEdgeId)) {
    session.leakingEdges.push(fault.leakingEdgeId);
  }

  const latencyMs = Math.max(1, Math.round(performance.now() - t0));
  appendToolEvent(session, {
    tool: "inject_fault",
    args: { node_id: fault.nodeId, fault_id: fault.id },
    outcome: "ok",
    detail: `Injected ${fault.code} on "${fault.nodeId}"`,
    latencyMs,
  });

  broadcastSession(session);
  const challenge =
    session.language === "en-IN"
      ? fault.coachChallengeEnglish
      : fault.coachChallengeHinglish;

  return {
    ok: true,
    message: `Fault ${fault.code} is now flashing red on ${fault.nodeId}: ${fault.bannerText}`,
    challenge,
    latencyMs,
  };
}

export function executeResolveFault(
  session: SessionState,
  nodeId: string,
  fixLabel?: string
): { ok: boolean; message: string; latencyMs: number } {
  const t0 = performance.now();
  markSessionActive(session);

  const fault =
    session.pack.faults.find((f) => f.nodeId === nodeId) ??
    session.pack.faults.find((f) => session.nodeStates[f.nodeId]?.status === "fault") ??
    session.pack.faults[0];

  if (!fault) {
    const latencyMs = Math.max(1, Math.round(performance.now() - t0));
    return { ok: false, message: "No active fault found.", latencyMs };
  }

  session.nodeStates[fault.nodeId] = {
    status: "resolved",
    resolvedLabel: fixLabel || fault.resolvedLabel,
    updatedAt: Date.now(),
  };

  // Also reveal the final safeguard node (usually the last node in pack)
  const finalNode = session.pack.nodes[session.pack.nodes.length - 1];
  if (finalNode && session.nodeStates[finalNode.id]?.status === "latent") {
    session.nodeStates[finalNode.id] = {
      status: "resolved",
      resolvedLabel: fixLabel || fault.resolvedLabel,
      updatedAt: Date.now(),
    };
  }

  session.leakingEdges = session.leakingEdges.filter((e) => e !== fault.leakingEdgeId);
  syncUnlockedEdges(session);

  // Boost linked rubric score immediately so UI reflects resolution even before async Prism lands
  const linkedRubric = session.rubricScores[fault.rubricId];
  if (linkedRubric && linkedRubric.probability < 0.85) {
    linkedRubric.probability = 0.88;
    linkedRubric.source = "heuristic";
    linkedRubric.updatedAt = Date.now();
  }

  const latencyMs = Math.max(1, Math.round(performance.now() - t0));
  appendToolEvent(session, {
    tool: "resolve_fault",
    args: { node_id: fault.nodeId, fix: fixLabel || fault.resolvedLabel },
    outcome: "ok",
    detail: `Healed ${fault.code} → ${fixLabel || fault.resolvedLabel}`,
    latencyMs,
  });

  broadcastSession(session);
  return {
    ok: true,
    message: `Fault ${fault.code} resolved on ${fault.nodeId} (${fixLabel || fault.resolvedLabel}).`,
    latencyMs,
  };
}

export function updateRubricScores(
  session: SessionState,
  updates: Record<string, number>,
  source: "prism" | "heuristic",
  latencyMs: number
): void {
  const now = Date.now();
  for (const [id, rawProb] of Object.entries(updates)) {
    const existing = session.rubricScores[id];
    if (!existing) continue;
    const clamped = Math.max(0.02, Math.min(0.99, Number(rawProb)));
    // Preserve highest demonstrated mastery across turns while letting Prism recalibrate accurately
    existing.probability = Math.max(existing.probability * 0.65, clamped);
    existing.source = source;
    existing.latencyMs = latencyMs;
    existing.updatedAt = now;
  }

  appendToolEvent(session, {
    tool: "prism_score",
    args: {
      source,
      avg: `${Math.round(computeOverallMastery(session))}%`,
    },
    outcome: "async",
    detail:
      source === "prism"
        ? `Sarvam Prism scored ${Object.keys(updates).length} rubric checks`
        : `Heuristic rubric telemetry updated`,
    latencyMs,
  });

  broadcastSession(session);
}

export function setSessionReport(session: SessionState, report: BlindSpotReport): void {
  session.report = report;
  session.status = "completed";
  broadcastSession(session);
}

export function computeOverallMastery(session: SessionState): number {
  const scores = Object.values(session.rubricScores);
  if (scores.length === 0) return 0;
  const avg = scores.reduce((sum, s) => sum + s.probability, 0) / scores.length;
  return Math.round(avg * 100);
}

export function getBudgetStatus() {
  const store = getStore();
  const estInrSpent = Number((store.dailyVoiceMinutesUsed * 3.5).toFixed(2));
  return {
    dailyVoiceMinutesUsed: Number(store.dailyVoiceMinutesUsed.toFixed(2)),
    estInrSpent,
    dailyBudgetCapInr: store.dailyBudgetCapInr,
    withinCap: estInrSpent < store.dailyBudgetCapInr,
  };
}

export function recordVoiceDuration(seconds: number): void {
  getStore().dailyVoiceMinutesUsed += Math.max(0, seconds) / 60;
}
