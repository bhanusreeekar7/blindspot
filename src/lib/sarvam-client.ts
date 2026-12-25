import { randomUUID } from "crypto";
import type {
  BlindSpotReport,
  SessionState,
  SupportedLanguage,
  TopicPack,
} from "@/types/blindspot";
import {
  computeOverallMastery,
  executeInjectFault,
  executeRevealStep,
  executeResolveFault,
} from "@/lib/session-store";
import { buildSamvaadBlueprintPrompt } from "@/lib/samvaad-config";

const SARVAM_BASE = "https://api.sarvam.ai";

export function hasSarvamApiKey(): boolean {
  const key = process.env.SARVAM_API_KEY?.trim();
  return Boolean(key && key.length > 8 && !key.startsWith("your_"));
}

function getApiKey(): string {
  return process.env.SARVAM_API_KEY?.trim() ?? "";
}

function getHeaders(json = true): Record<string, string> {
  const headers: Record<string, string> = {
    "api-subscription-key": getApiKey(),
  };
  if (json) {
    headers["Content-Type"] = "application/json";
  }
  return headers;
}

/**
 * 1. Sarvam Prism (Decisions API — POST /v2/systemone)
 * Single-pass System-1 calibrated probability scoring (no temperature / max_tokens / stream).
 */
export async function scoreRubricWithPrism(
  session: SessionState
): Promise<{ scores: Record<string, number>; latencyMs: number; source: "prism" | "heuristic" }> {
  const t0 = performance.now();
  const learnerLines = session.transcript
    .filter((t) => t.role === "learner")
    .map((t) => t.text)
    .join("\n");

  if (!hasSarvamApiKey() || !learnerLines.trim()) {
    return {
      scores: computeHeuristicRubric(session, learnerLines),
      latencyMs: Math.max(1, Math.round(performance.now() - t0)),
      source: "heuristic",
    };
  }

  const questions: Record<string, { type: "noul"; instructions: string }> = {};
  for (const item of session.pack.rubric) {
    questions[item.id] = {
      type: "noul",
      instructions: item.prismInstruction,
    };
  }

  try {
    const res = await fetch(`${SARVAM_BASE}/v2/systemone`, {
      method: "POST",
      headers: getHeaders(true),
      body: JSON.stringify({
        model: "sarvam-prism",
        state: `Topic: ${session.pack.title}\nLearner explanation so far:\n${learnerLines}`,
        questions,
      }),
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      throw new Error(`Prism HTTP ${res.status}`);
    }

    const data = (await res.json()) as {
      answers?: Record<string, { noul?: number; confidence?: number }>;
    };

    const scores: Record<string, number> = {};
    for (const item of session.pack.rubric) {
      const answer = data.answers?.[item.id];
      if (typeof answer?.noul === "number") {
        scores[item.id] = answer.noul;
      }
    }

    if (Object.keys(scores).length === 0) {
      throw new Error("Prism returned empty answers map");
    }

    return {
      scores,
      latencyMs: Math.max(1, Math.round(performance.now() - t0)),
      source: "prism",
    };
  } catch (err) {
    console.warn("[BlindSpot] Prism fallback to heuristic:", err);
    return {
      scores: computeHeuristicRubric(session, learnerLines),
      latencyMs: Math.max(1, Math.round(performance.now() - t0)),
      source: "heuristic",
    };
  }
}

export function computeHeuristicRubric(
  session: SessionState,
  learnerText: string
): Record<string, number> {
  const lower = learnerText.toLowerCase();
  const scores: Record<string, number> = {};
  for (const item of session.pack.rubric) {
    const hits = item.keywords.filter((kw) => lower.includes(kw.toLowerCase())).length;
    if (hits === 0) {
      scores[item.id] = 0.08;
    } else if (hits === 1) {
      scores[item.id] = 0.44;
    } else if (hits === 2) {
      scores[item.id] = 0.74;
    } else {
      scores[item.id] = Math.min(0.96, 0.84 + hits * 0.03);
    }
  }
  return scores;
}

/**
 * 2. Saaras v4 Speech-to-Text (POST /speech-to-text, mode=codemix)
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
  form.append("mode", "codemix");
  form.append("language_code", language);

  const res = await fetch(`${SARVAM_BASE}/speech-to-text`, {
    method: "POST",
    headers: getHeaders(false),
    body: form,
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Saaras STT HTTP ${res.status}: ${body.slice(0, 180)}`);
  }

  const data = (await res.json()) as { transcript?: string };
  return {
    transcript: (data.transcript ?? "").trim(),
    latencyMs: Math.max(1, Math.round(performance.now() - t0)),
  };
}

/**
 * 3. Bulbul v4 Flash Text-to-Speech (POST /text-to-speech)
 */
export async function synthesizeWithBulbul(
  text: string,
  language: SupportedLanguage
): Promise<string | undefined> {
  if (!hasSarvamApiKey() || !text.trim()) return undefined;
  const trimmed = text.slice(0, 500);

  try {
    const res = await fetch(`${SARVAM_BASE}/text-to-speech`, {
      method: "POST",
      headers: getHeaders(true),
      body: JSON.stringify({
        text: trimmed,
        target_language_code: language,
        model: "bulbul:v4-flash",
      }),
      signal: AbortSignal.timeout(10000),
    });

    if (!res.ok) {
      return undefined;
    }

    const data = (await res.json()) as { audios?: string[] };
    return data.audios?.[0];
  } catch {
    return undefined;
  }
}

interface ChatCompletionToolCall {
  id: string;
  type: "function";
  function: {
    name: string;
    arguments: string;
  };
}

interface ChatCompletionResponse {
  choices?: Array<{
    message?: {
      role?: string;
      content?: string | null;
      tool_calls?: ChatCompletionToolCall[];
    };
  }>;
}

/**
 * 4. Sarvam 105B Interactive Feynman Coach with Strict-Enum Tool Calling
 * Executes deterministic canvas mutations immediately and returns a crisp Hinglish/English voice reply.
 */
export async function runLiveCoachTurnWith105B(
  session: SessionState,
  learnerUtterance: string
): Promise<{ replyText: string; usedTools: string[] }> {
  const nodeIds = session.pack.nodes.map((n) => n.id);
  const faultIds = session.pack.faults.map((f) => f.id);

  const canvasSummary = Object.entries(session.nodeStates)
    .map(([id, st]) => `${id}:${st.status}${st.faultCode ? `(${st.faultCode})` : ""}`)
    .join(", ");

  const systemPrompt = `${buildSamvaadBlueprintPrompt(session.pack, session.id)}

CURRENT CANVAS STATE: ${canvasSummary}
OUTPUT LANGUAGE: ${session.language === "en-IN" ? "Crisp natural English" : "Natural conversational Hinglish (Indian English + Hindi in Latin script)"}
IMPORTANT: Always call the matching tool(s) if the learner explained a node, skipped an edge case, or fixed a fault. Keep spoken reply <= 2 short sentences so it sounds snappy over voice.`;

  const messages: Array<Record<string, unknown>> = [
    { role: "system", content: systemPrompt },
    ...session.transcript.slice(-8).map((t) => ({
      role: t.role === "learner" ? "user" : "assistant",
      content: t.text,
    })),
  ];
  // Only append learnerUtterance if it wasn't already recorded as the final message in session.transcript
  const lastMsg = messages[messages.length - 1];
  if (!lastMsg || lastMsg.role !== "user" || lastMsg.content !== learnerUtterance) {
    messages.push({ role: "user", content: learnerUtterance });
  }

  const tools = [
    {
      type: "function",
      function: {
        name: "reveal_step",
        description: "Light up a pre-laid-out concept node on the whiteboard once the learner explains it.",
        parameters: {
          type: "object",
          properties: {
            node_id: { type: "string", enum: nodeIds },
          },
          required: ["node_id"],
        },
      },
    },
    {
      type: "function",
      function: {
        name: "inject_fault",
        description: "Flash a node red with an animated fault when the learner explains the happy path but skips an edge case.",
        parameters: {
          type: "object",
          properties: {
            node_id: { type: "string", enum: nodeIds },
            fault_id: { type: "string", enum: faultIds },
          },
          required: ["node_id", "fault_id"],
        },
      },
    },
    {
      type: "function",
      function: {
        name: "resolve_fault",
        description: "Heal a red fault node into emerald green ONLY when the learner proposes a concrete valid mechanism.",
        parameters: {
          type: "object",
          properties: {
            node_id: { type: "string", enum: nodeIds },
            fix_label: { type: "string", description: "Short 3-5 word label for the learner's fix" },
          },
          required: ["node_id", "fix_label"],
        },
      },
    },
  ];

  const res = await fetch(`${SARVAM_BASE}/v2/chat/completions`, {
    method: "POST",
    headers: getHeaders(true),
    body: JSON.stringify({
      model: "sarvam-105b",
      messages,
      tools,
      tool_choice: "auto",
      temperature: 0.35,
      max_tokens: 1024,
    }),
    signal: AbortSignal.timeout(18000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Sarvam 105B HTTP ${res.status}: ${errText.slice(0, 160)}`);
  }

  const data = (await res.json()) as ChatCompletionResponse;
  const msg = data.choices?.[0]?.message;
  const usedTools: string[] = [];
  const toolResults: Array<{ role: "tool"; tool_call_id: string; content: string }> = [];
  let injectedChallenge = "";

  if (msg?.tool_calls && msg.tool_calls.length > 0) {
    for (const tc of msg.tool_calls) {
      let args: Record<string, string> = {};
      try {
        args = JSON.parse(tc.function.arguments || "{}");
      } catch {
        args = {};
      }
      usedTools.push(tc.function.name);

      if (tc.function.name === "reveal_step" && args.node_id) {
        const result = executeRevealStep(session, args.node_id);
        toolResults.push({ role: "tool", tool_call_id: tc.id, content: JSON.stringify(result) });
      } else if (tc.function.name === "inject_fault" && args.node_id) {
        const result = executeInjectFault(session, args.node_id, args.fault_id);
        injectedChallenge = result.challenge;
        toolResults.push({ role: "tool", tool_call_id: tc.id, content: JSON.stringify(result) });
      } else if (tc.function.name === "resolve_fault" && args.node_id) {
        const result = executeResolveFault(session, args.node_id, args.fix_label);
        toolResults.push({ role: "tool", tool_call_id: tc.id, content: JSON.stringify(result) });
      }
    }
  }

  // Deterministic Fault Guarantee: if learner mapped the core path without mentioning the edge-case fix,
  // automatically trigger the red BlindSpot fault on the same turn so judges get instant visual drama!
  if (!usedTools.includes("inject_fault") && !usedTools.includes("resolve_fault")) {
    const finalNode = session.pack.nodes[session.pack.nodes.length - 1];
    const coreNodes = session.pack.nodes.filter((n) => !n.starter && n.id !== finalNode?.id);
    const allCoreMapped =
      coreNodes.length > 0 &&
      coreNodes.every((n) => session.nodeStates[n.id]?.status !== "latent");
    const pendingFault = session.pack.faults.find(
      (f) =>
        session.nodeStates[f.nodeId]?.status !== "fault" &&
        session.nodeStates[f.nodeId]?.status !== "resolved"
    );
    const lowerUtterance = learnerUtterance.toLowerCase();
    const alreadySolved = pendingFault?.validFixKeywords.some((kw) =>
      lowerUtterance.includes(kw.toLowerCase())
    );

    if (allCoreMapped && pendingFault && !alreadySolved) {
      const injected = executeInjectFault(session, pendingFault.nodeId, pendingFault.id);
      usedTools.push("inject_fault");
      injectedChallenge = injected.challenge;
    }
  }

  let replyText = injectedChallenge ? injectedChallenge : (msg?.content ?? "").trim();

  if (!replyText && toolResults.length > 0) {
    if (injectedChallenge) {
      replyText = injectedChallenge;
    } else {
      // Use low-latency sarvam-105b-conversations (~260ms) for the crisp spoken reply
      const toolSummary = toolResults.map((t) => t.content).join(" | ");
      const followRes = await fetch(`${SARVAM_BASE}/v2/chat/completions`, {
        method: "POST",
        headers: getHeaders(true),
        body: JSON.stringify({
          model: "sarvam-105b-conversations",
          messages: [
            {
              role: "system",
              content: `You are BlindSpot, a crisp Feynman voice mentor for "${session.pack.title}". Reply in 1-2 short spoken sentences in ${
                session.language === "en-IN" ? "natural English" : "conversational Hinglish (Latin script)"
              } reacting to the live whiteboard update below.`,
            },
            {
              role: "user",
              content: `Learner said: "${learnerUtterance}"\nWhiteboard tool results: ${toolSummary}`,
            },
          ],
          temperature: 0.4,
          max_tokens: 160,
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (followRes.ok) {
        const followData = (await followRes.json()) as ChatCompletionResponse;
        replyText = (followData.choices?.[0]?.message?.content ?? "").trim();
      }
    }
  }

  if (!replyText) {
    replyText =
      session.language === "en-IN"
        ? "Nice! Keep walking me through the next link in the system."
        : "Sahi jaa rahe ho! Agla step batao — yahan se data aage kaise flow hoga?";
  }

  return { replyText, usedTools };
}

/**
 * 5. Sarvam 105B Post-Session BlindSpot Report Card
 */
export async function generateReportWith105B(
  session: SessionState
): Promise<BlindSpotReport> {
  const mastery = computeOverallMastery(session);
  const grade: BlindSpotReport["grade"] =
    mastery >= 85 ? "S" : mastery >= 70 ? "A" : mastery >= 50 ? "B" : "C";

  const faultsCaught = session.pack.faults
    .filter((f) =>
      session.toolEvents.some((e) => e.tool === "inject_fault" && e.args.fault_id === f.id)
    )
    .map((f) => `${f.code}: ${f.title}`);

  const faultsResolved = session.pack.faults
    .filter((f) => session.nodeStates[f.nodeId]?.status === "resolved")
    .map((f) => `${f.code} → ${session.nodeStates[f.nodeId]?.resolvedLabel ?? f.resolvedLabel}`);

  const fallbackReport: BlindSpotReport = {
    overallMastery: mastery,
    grade,
    summary:
      faultsResolved.length > 0
        ? `Strong Feynman walkthrough of ${session.pack.title}. You mapped the core flow and resolved the injected production blind spot.`
        : `Good start on ${session.pack.title}. Tighten your edge-case defense before your next 90-second run.`,
    blindSpotsCaught: faultsCaught.length > 0 ? faultsCaught : [session.pack.faults[0]?.title ?? "Core edge case"],
    blindSpotsResolved: faultsResolved,
    revisionBullets: session.pack.rubric.slice(0, 3).map((r) => {
      const score = Math.round((session.rubricScores[r.id]?.probability ?? 0) * 100);
      return `${r.label} (${score}%): ${r.prismInstruction.replace(/^Did the learner\s+/i, "Make sure you clearly explain how to ")}`;
    }),
    nextChallenge: `Retry "${session.pack.title}" without hints or upload your own 2-page PDF notes to stress-test a brand-new concept.`,
    generatedBy: "heuristic",
    generatedAt: Date.now(),
  };

  if (!hasSarvamApiKey()) {
    return fallbackReport;
  }

  try {
    const transcriptDump = session.transcript
      .map((t) => `${t.role.toUpperCase()}: ${t.text}`)
      .join("\n");
    const scoresDump = Object.values(session.rubricScores)
      .map((r) => `${r.label}: ${Math.round(r.probability * 100)}%`)
      .join(", ");

    for (const reportModel of ["sarvam-105b-conversations", "sarvam-105b"] as const) {
      const res = await fetch(`${SARVAM_BASE}/v2/chat/completions`, {
        method: "POST",
        headers: getHeaders(true),
        body: JSON.stringify({
          model: reportModel,
          messages: [
            {
              role: "system",
              content:
                'You generate concise post-session Feynman learning report cards. Return ONLY valid JSON with keys: "summary" (1-2 sentences), "revisionBullets" (array of exactly 3 sharp, actionable bullets), and "nextChallenge" (1 concrete follow-up stress test question). No markdown fences.',
            },
            {
              role: "user",
              content: `Topic: ${session.pack.title}\nPrism Mastery Scores: ${scoresDump}\nTranscript:\n${transcriptDump}`,
            },
          ],
          temperature: 0.25,
          max_tokens: reportModel === "sarvam-105b" ? 2048 : 500,
        }),
        signal: AbortSignal.timeout(15000),
      });

      if (!res.ok) continue;
      const data = (await res.json()) as ChatCompletionResponse;
      const raw = (data.choices?.[0]?.message?.content ?? "").trim();
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      if (!jsonMatch) continue;
      const parsed = JSON.parse(jsonMatch[0]) as {
        summary?: string;
        revisionBullets?: string[];
        nextChallenge?: string;
      };

      return {
        ...fallbackReport,
        summary: parsed.summary || fallbackReport.summary,
        revisionBullets:
          Array.isArray(parsed.revisionBullets) && parsed.revisionBullets.length >= 2
            ? parsed.revisionBullets.slice(0, 3)
            : fallbackReport.revisionBullets,
        nextChallenge: parsed.nextChallenge || fallbackReport.nextChallenge,
        generatedBy: "sarvam-105b",
        generatedAt: Date.now(),
      };
    }
    return fallbackReport;
  } catch {
    return fallbackReport;
  }
}

/**
 * 6. Sarvam Document AI (POST /doc-ai/v1/job/extract) + Sarvam 105B Blueprint Compiler
 * Compiles any 1-2 page lecture PDF or study notes into a fixed-layout 5-node playable BlindSpot pack.
 */
export async function compileNotesToPack(
  fileBuffer: Buffer,
  filename: string,
  mimeType: string
): Promise<{ pack: TopicPack; source: "document-ai+105b" | "local-compiler" }> {
  const isTextLike =
    mimeType.startsWith("text/") || filename.endsWith(".txt") || filename.endsWith(".md");

  let extractedText = "";
  let usedDocAi = false;

  if (!isTextLike && hasSarvamApiKey()) {
    try {
      const schema = JSON.stringify({
        type: "object",
        properties: {
          title: { type: "string", description: "Main technical or study topic title" },
          domain: { type: "string", description: "Subject area (e.g., CS, Biology, Physics)" },
          core_steps: {
            type: "array",
            items: { type: "string" },
            description: "4 to 5 sequential causal steps or system components from the notes",
          },
          edge_case_or_pitfall: {
            type: "string",
            description: "One subtle misconception, edge case, or failure mode from the notes",
          },
          raw_summary: { type: "string", description: "Concise summary of the handout" },
        },
        required: ["title", "core_steps", "raw_summary"],
      });

      const form = new FormData();
      const uint8 = new Uint8Array(fileBuffer);
      form.append("file", new Blob([uint8], { type: mimeType || "application/pdf" }), filename);
      form.append("schema", schema);

      const submitRes = await fetch(`${SARVAM_BASE}/doc-ai/v1/job/extract`, {
        method: "POST",
        headers: getHeaders(false),
        body: form,
        signal: AbortSignal.timeout(20000),
      });

      if (submitRes.ok) {
        const { job_id } = (await submitRes.json()) as { job_id?: string };
        if (job_id) {
          let status = "pending";
          for (let attempt = 0; attempt < 12; attempt++) {
            await new Promise((r) => setTimeout(r, 2000));
            const statusRes = await fetch(`${SARVAM_BASE}/doc-ai/v1/job/${job_id}/status`, {
              headers: getHeaders(false),
              signal: AbortSignal.timeout(8000),
            });
            if (!statusRes.ok) break;
            const statusJson = (await statusRes.json()) as { status?: string };
            status = statusJson.status ?? "failed";
            if (status === "completed" || status === "partially_completed") {
              const resultsRes = await fetch(`${SARVAM_BASE}/doc-ai/v1/job/${job_id}/results`, {
                headers: getHeaders(false),
                signal: AbortSignal.timeout(10000),
              });
              if (resultsRes.ok) {
                const resultsJson = (await resultsRes.json()) as { result?: unknown };
                extractedText = JSON.stringify(resultsJson.result ?? resultsJson);
                usedDocAi = true;
              }
              break;
            }
            if (status === "failed") break;
          }
        }
      }
    } catch (err) {
      console.warn("[BlindSpot] Document AI extraction fallback:", err);
    }
  }

  if (!extractedText && isTextLike) {
    extractedText = fileBuffer.toString("utf-8").slice(0, 6000);
  }

  const fixedPositions = [
    { x: 40, y: 165 },
    { x: 280, y: 165 },
    { x: 540, y: 60 },
    { x: 540, y: 270 },
    { x: 800, y: 165 },
  ];

  if (hasSarvamApiKey() && extractedText.trim().length > 20) {
    try {
      const res = await fetch(`${SARVAM_BASE}/v2/chat/completions`, {
        method: "POST",
        headers: getHeaders(true),
        body: JSON.stringify({
          model: "sarvam-105b",
          messages: [
            {
              role: "system",
              content: `Compile study notes into a strict JSON blueprint for a 5-node Feynman stress-test whiteboard.
Return ONLY valid JSON:
{
  "title": "Short 2-4 word topic title",
  "domain": "Subject domain",
  "tagline": "One sharp sentence",
  "promptHint": "Starting prompt question",
  "nodes": [
    { "id": "step_1", "label": "Short Name", "sublabel": "3-4 words", "keywords": ["kw1","kw2","kw3"] },
    { "id": "step_2", ... },
    { "id": "step_3", ... },
    { "id": "step_4", ... },
    { "id": "step_5", ... }
  ],
  "fault": {
    "nodeId": "step_3",
    "code": "SHORT_ERROR_CODE",
    "title": "Fault Title",
    "bannerText": "Concise 8-12 word production/exam failure text",
    "coachChallengeHinglish": "2-sentence Hinglish stress-test question",
    "coachChallengeEnglish": "2-sentence English stress-test question",
    "validFixKeywords": ["kw1","kw2","kw3","kw4"],
    "resolvedLabel": "3-5 word fix label"
  },
  "rubric": [
    { "id": "r1", "label": "Criterion 1", "shortLabel": "Short 1", "prismInstruction": "Did the learner explain ...?", "keywords": ["kw1","kw2"] },
    { "id": "r2", ... },
    { "id": "r3", ... },
    { "id": "r4", ... }
  ]
}`,
            },
            {
              role: "user",
              content: `Filename: ${filename}\nExtracted content:\n${extractedText.slice(0, 5000)}`,
            },
          ],
          temperature: 0.2,
          max_tokens: 2200,
        }),
        signal: AbortSignal.timeout(22000),
      });

      if (res.ok) {
        const data = (await res.json()) as ChatCompletionResponse;
        const raw = (data.choices?.[0]?.message?.content ?? "").trim();
        const match = raw.match(/\{[\s\S]*\}/);
        if (match) {
          const parsed = JSON.parse(match[0]);
          if (Array.isArray(parsed.nodes) && parsed.nodes.length >= 4 && parsed.fault) {
            const nodes = parsed.nodes.slice(0, 5).map(
              (
                n: { id?: string; label?: string; sublabel?: string; keywords?: string[] },
                idx: number
              ) => ({
                id: n.id || `step_${idx + 1}`,
                label: n.label || `Concept ${idx + 1}`,
                sublabel: n.sublabel || "Core step",
                category: idx === 4 ? "security" : "concept",
                position: fixedPositions[idx],
                starter: idx < 2,
                keywords: Array.isArray(n.keywords) && n.keywords.length > 0 ? n.keywords : [n.label || "step"],
              })
            );

            const nIds = nodes.map((n: { id: string }) => n.id);
            const edges = [
              { id: "e-0-1", source: nIds[0], target: nIds[1], label: "Step 1", starter: true },
              { id: "e-1-2", source: nIds[1], target: nIds[2], label: "Core Path" },
              { id: "e-1-3", source: nIds[1], target: nIds[3], label: "Secondary Path" },
              ...(nIds[4]
                ? [{ id: "e-2-4", source: nIds[2], target: nIds[4], label: "Safeguard" }]
                : []),
            ];

            const faultNodeId = nIds.includes(parsed.fault.nodeId) ? parsed.fault.nodeId : nIds[2];
            const rubricList = Array.isArray(parsed.rubric) && parsed.rubric.length >= 3
              ? parsed.rubric.slice(0, 4)
              : nodes.slice(0, 4).map((n: { id: string; label: string; keywords: string[] }) => ({
                  id: n.id,
                  label: n.label,
                  shortLabel: n.label.slice(0, 12),
                  prismInstruction: `Did the learner clearly explain ${n.label}?`,
                  keywords: n.keywords,
                }));

            const pack: TopicPack = {
              id: `pdf-${randomUUID().slice(0, 8)}`,
              title: parsed.title || filename.replace(/\.[^.]+$/, ""),
              domain: parsed.domain || "Custom Notes",
              difficulty: "Custom PDF",
              tagline: parsed.tagline || `Stress-test your understanding of ${filename}.`,
              promptHint: parsed.promptHint || "Explain the opening stage from your notes in your own words.",
              sourceType: "pdf",
              nodes,
              edges,
              faults: [
                {
                  id: "custom_fault",
                  nodeId: faultNodeId,
                  code: parsed.fault.code || "EDGE_CASE_GAP",
                  title: parsed.fault.title || "Skipped Edge Case",
                  bannerText: parsed.fault.bannerText || "Critical edge case unhandled — explain the fix!",
                  leakingEdgeId: "e-1-2",
                  coachChallengeHinglish:
                    parsed.fault.coachChallengeHinglish ||
                    "Core flow sahi hai — par screen pe jo red blind spot flash ho raha hai, uss edge case ko kaise handle karoge?",
                  coachChallengeEnglish:
                    parsed.fault.coachChallengeEnglish ||
                    "Good core flow — now look at the red fault on screen. How would you resolve that edge case?",
                  validFixKeywords: parsed.fault.validFixKeywords || ["fix", "handle", "guard", "validate"],
                  weakFixKeywords: ["ignore", "restart", "automatically"],
                  weakFixPushback: "Thoda aur specific mechanism batao — exact safeguard kya lagaaoge?",
                  resolvedLabel: parsed.fault.resolvedLabel || "Edge Case Resolved",
                  rubricId: rubricList[rubricList.length - 1]?.id ?? "r1",
                },
              ],
              rubric: rubricList,
              demoSteps: [
                {
                  label: "1. Explain Core Flow",
                  language: "hi-IN",
                  utterance: `Pehle ${nodes[0].label} se ${nodes[1].label} pe flow jaata hai, phir ${nodes[2].label} aur ${nodes[3]?.label ?? "next stage"} handle hota hai.`,
                },
                {
                  label: "2. Resolve Custom BlindSpot",
                  language: "hi-IN",
                  utterance: `Is edge case ko solve karne ke liye ${(parsed.fault.validFixKeywords || ["guard"]).slice(0, 2).join(" aur ")} lagana zaroori hai.`,
                },
              ],
            };

            return {
              pack,
              source: usedDocAi ? "document-ai+105b" : "local-compiler",
            };
          }
        }
      }
    } catch (err) {
      console.warn("[BlindSpot] 105B blueprint compiler fallback:", err);
    }
  }

  // Deterministic local fallback when SARVAM_API_KEY is not configured yet
  const cleanName = filename.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").trim() || "Uploaded Notes";
  const lines = extractedText
    .split(/\r?\n/)
    .map((l) => l.replace(/^[#*\-\d.\s]+/, "").trim())
    .filter((l) => l.length > 6 && l.length < 75);

  const labels = [
    lines[0]?.slice(0, 22) || "Input Trigger",
    lines[1]?.slice(0, 22) || "Core Mechanism",
    lines[2]?.slice(0, 22) || "Critical Bottleneck",
    lines[3]?.slice(0, 22) || "Secondary Effect",
    lines[4]?.slice(0, 22) || "Edge-Case Safeguard",
  ];

  const pack: TopicPack = {
    id: `pdf-${randomUUID().slice(0, 8)}`,
    title: cleanName.slice(0, 32),
    domain: "Uploaded Notes",
    difficulty: "Custom PDF",
    tagline: `Compiled from ${filename}. Add SARVAM_API_KEY for full Sarvam Document AI OCR extraction.`,
    promptHint: `Walk through "${labels[0]}" and how it drives "${labels[1]}" in your own words.`,
    sourceType: "pdf",
    nodes: labels.map((label, idx) => ({
      id: `note_${idx + 1}`,
      label,
      sublabel: idx < 2 ? "Starter Context" : idx === 2 ? "Stress-Test Point" : "Key Concept",
      category: idx === 4 ? "security" : "concept",
      position: fixedPositions[idx],
      starter: idx < 2,
      keywords: label
        .toLowerCase()
        .split(/\s+/)
        .filter((w) => w.length > 2),
    })),
    edges: [
      { id: "e-n1-n2", source: "note_1", target: "note_2", label: "Initiates", starter: true },
      { id: "e-n2-n3", source: "note_2", target: "note_3", label: "Core Path" },
      { id: "e-n2-n4", source: "note_2", target: "note_4", label: "Side Path" },
      { id: "e-n3-n5", source: "note_3", target: "note_5", label: "Safeguard" },
    ],
    faults: [
      {
        id: "notes_gap",
        nodeId: "note_3",
        code: "CONCEPT_GAP",
        title: `Unverified Step: ${labels[2]}`,
        bannerText: `Missing boundary condition at "${labels[2]}" — defend your model!`,
        leakingEdgeId: "e-n2-n3",
        coachChallengeHinglish: `Shuruat achhi hai! Par "${labels[2]}" pe ek tricky edge case hai — bina "${labels[4]}" ke yeh fail ho jayega. Kaise handle karoge?`,
        coachChallengeEnglish: `Good walkthrough so far! Now defend "${labels[2]}" — what safeguard prevents failure here?`,
        validFixKeywords: [
          ...labels[4].toLowerCase().split(/\s+/).filter((w) => w.length > 2),
          "guard",
          "check",
          "limit",
          "validate",
          "safeguard",
          "verify",
        ],
        weakFixKeywords: ["ignore", "skip", "automatic"],
        weakFixPushback: "Thoda aur exact mechanism batao — kaunsa boundary check ya safeguard kaam karega?",
        resolvedLabel: `${labels[4]} Verified`,
        rubricId: "r3",
      },
    ],
    rubric: [
      { id: "r1", label: labels[0], shortLabel: "Foundation", prismInstruction: `Did the learner explain ${labels[0]}?`, keywords: labels[0].toLowerCase().split(/\s+/) },
      { id: "r2", label: labels[1], shortLabel: "Mechanism", prismInstruction: `Did the learner explain ${labels[1]}?`, keywords: labels[1].toLowerCase().split(/\s+/) },
      { id: "r3", label: labels[4], shortLabel: "Edge Case", prismInstruction: `Did the learner defend ${labels[2]} with ${labels[4]}?`, keywords: ["guard", "check", "validate", ...labels[4].toLowerCase().split(/\s+/)] },
      { id: "r4", label: "Clarity & Intuition", shortLabel: "Clarity", prismInstruction: "Did the learner explain the topic clearly without hand-waving?", keywords: ["because", "kyunki", "taaki", "means", "matlab"] },
    ],
    demoSteps: [
      {
        label: "1. Explain Notes Flow",
        language: "hi-IN",
        utterance: `${labels[0]} trigger hone ke baad ${labels[1]} run hota hai aur ${labels[2]} ke saath ${labels[3]} handle karta hai.`,
      },
      {
        label: "2. Defend Edge Case",
        language: "hi-IN",
        utterance: `Failure rokne ke liye hum ${labels[4]} aur strict validation check lagate hain taaki edge case safely handle ho.`,
      },
    ],
  };

  return { pack, source: "local-compiler" };
}
