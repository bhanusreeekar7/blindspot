import { createHmac, timingSafeEqual } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  appendTranscript,
  executeInjectFault,
  executeRevealStep,
  executeResolveFault,
  getLatestSession,
  getSession,
  updateRubricScores,
} from "@/lib/session-store";
import { scoreRubricWithPrism } from "@/lib/sarvam-client";

const toolPayloadSchema = z.object({
  session_id: z.string().optional(),
  action: z.enum(["reveal_step", "inject_fault", "resolve_fault"]),
  node_id: z.string().min(1),
  fault_id: z.string().optional(),
  fix_label: z.string().optional(),
  utterance: z.string().optional(),
});

function verifySamvaadSignature(req: NextRequest, rawBody: string): boolean {
  const secret = process.env.SARVAM_WEBHOOK_SECRET?.trim();
  if (!secret) return true; // Optional in local dev; enforced when signing secret is set

  const ts = req.headers.get("sarvam-timestamp");
  const sigHeader = req.headers.get("sarvam-signature");
  if (!ts || !sigHeader) return false;

  const expectedHex = createHmac("sha256", secret)
    .update(`${ts}.${rawBody}`)
    .digest("hex");
  const providedHex = sigHeader.replace(/^sha256=/, "");

  if (expectedHex.length !== providedHex.length) return false;
  return timingSafeEqual(Buffer.from(expectedHex), Buffer.from(providedHex));
}

/**
 * <50ms deterministic HTTPS Tool Webhook for Sarvam Voice Agents (Samvaad).
 * Executes pure in-memory blueprint state mutations, broadcasts an SSE snapshot immediately,
 * and schedules Sarvam Prism rubric scoring asynchronously off the critical voice hot path.
 */
export async function POST(req: NextRequest) {
  const t0 = performance.now();
  const rawBody = await req.text();

  if (!verifySamvaadSignature(req, rawBody)) {
    return NextResponse.json({ ok: false, error: "Invalid Sarvam-Signature" }, { status: 401 });
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = toolPayloadSchema.safeParse(parsedJson);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Invalid tool arguments", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { session_id, action, node_id, fault_id, fix_label, utterance } = parsed.data;
  const session = (session_id ? getSession(session_id) : undefined) ?? getLatestSession();

  if (!session) {
    return NextResponse.json(
      { ok: false, error: "No active BlindSpot whiteboard session found." },
      { status: 404 }
    );
  }

  if (utterance?.trim()) {
    appendTranscript(session, {
      role: "learner",
      text: utterance.trim(),
      language: session.language,
    });
    // Fire Sarvam Prism asynchronously so webhook stays <50ms!
    void scoreRubricWithPrism(session).then(({ scores, latencyMs, source }) => {
      updateRubricScores(session, scores, source, latencyMs);
    });
  }

  let result: Record<string, unknown>;
  if (action === "reveal_step") {
    result = executeRevealStep(session, node_id);
  } else if (action === "inject_fault") {
    result = executeInjectFault(session, node_id, fault_id);
  } else {
    result = executeResolveFault(session, node_id, fix_label);
  }

  const totalLatencyMs = Math.max(1, Math.round(performance.now() - t0));

  return NextResponse.json({
    ...result,
    session_id: session.id,
    revision: session.revision,
    webhook_latency_ms: totalLatencyMs,
  });
}
