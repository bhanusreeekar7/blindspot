import type { TopicPack } from "@/types/blindspot";

export interface SamvaadToolSchema {
  name: string;
  method: "POST";
  url: string;
  description: string;
  bodyTemplate: Record<string, unknown>;
}

export function buildSamvaadBlueprintPrompt(pack: TopicPack, sessionId: string): string {
  const nodeList = pack.nodes
    .map((n) => `- "${n.id}" (${n.label}: ${n.sublabel})`)
    .join("\n");
  const faultList = pack.faults
    .map(
      (f) =>
        `- fault_id="${f.id}" on node_id="${f.nodeId}" (${f.code}): ${f.bannerText}\n  Valid fixes: ${f.validFixKeywords.slice(0, 5).join(", ")}\n  Challenge line: "${f.coachChallengeHinglish}"`
    )
    .join("\n");

  return `You are BlindSpot, a sharp, encouraging Feynman stress-test voice mentor helping a learner master "${pack.title}".
Speak naturally in the learner's language (Hinglish or English). Keep responses crisp (2-3 sentences max, conversational, never lecture).

SESSION ID: ${sessionId}

PRE-LAID-OUT CANVAS NODES (strict enum — ONLY pass these exact node_ids to tools):
${nodeList}

BLINDSPOT FAULT SCENARIOS:
${faultList}

RULES:
1. Never lecture passively. Ask the learner to explain how the system works step by step.
2. The instant the learner accurately mentions a node, call reveal_step(session_id="${sessionId}", node_id="...") so it lights up live on screen.
3. Once the core flow is explained but the learner skips the edge case, IMMEDIATELY call inject_fault(session_id="${sessionId}", node_id="...", fault_id="...") and challenge them to look at the flashing red node on screen.
4. FEYNMAN GATE: If the learner gives a vague/hand-wavy fix, push back in 1-2 crisp sentences and DO NOT call resolve_fault yet.
5. Only when they explain a concrete valid fix, call resolve_fault(session_id="${sessionId}", node_id="...", fix_label="...") and celebrate briefly!`;
}

export function buildSamvaadTools(baseUrl: string, pack: TopicPack, sessionId: string): SamvaadToolSchema[] {
  const cleanBase = baseUrl.replace(/\/$/, "");
  const nodeIds = pack.nodes.map((n) => n.id);
  const faultIds = pack.faults.map((f) => f.id);

  return [
    {
      name: "reveal_step",
      method: "POST",
      url: `${cleanBase}/api/samvaad/tool`,
      description: `Mark a concept node as explained and light it up live on the whiteboard. Allowed node_id values: ${nodeIds.join(", ")}.`,
      bodyTemplate: {
        session_id: sessionId,
        action: "reveal_step",
        node_id: "{{node_id}}",
        utterance: "{{user_transcript}}",
      },
    },
    {
      name: "inject_fault",
      method: "POST",
      url: `${cleanBase}/api/samvaad/tool`,
      description: `Trigger a live red animated failure on the canvas when the learner skips an edge case. Allowed fault_id values: ${faultIds.join(", ")}.`,
      bodyTemplate: {
        session_id: sessionId,
        action: "inject_fault",
        node_id: "{{node_id}}",
        fault_id: "{{fault_id}}",
        utterance: "{{user_transcript}}",
      },
    },
    {
      name: "resolve_fault",
      method: "POST",
      url: `${cleanBase}/api/samvaad/tool`,
      description: `Heal a flashing red fault node into emerald green ONLY after the learner explains a valid fix.`,
      bodyTemplate: {
        session_id: sessionId,
        action: "resolve_fault",
        node_id: "{{node_id}}",
        fix_label: "{{fix_label}}",
        utterance: "{{user_transcript}}",
      },
    },
  ];
}
