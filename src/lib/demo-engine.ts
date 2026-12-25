import type { SessionState } from "@/types/blindspot";
import {
  executeInjectFault,
  executeRevealStep,
  executeResolveFault,
} from "@/lib/session-store";

/**
 * Deterministic Feynman stress-test fallback when SARVAM_API_KEY is not set
 * (or as an instant zero-latency resilience backup).
 * Executes the same tool mutations (`reveal_step`, `inject_fault`, `resolve_fault`)
 * over SSE so the whiteboard works out of the box.
 */
export function runDemoCoachTurn(
  session: SessionState,
  learnerUtterance: string
): { replyText: string; usedTools: string[] } {
  const lower = learnerUtterance.toLowerCase();
  const usedTools: string[] = [];
  const isEnglish = session.language === "en-IN";

  // 1. Check if there is currently an active fault flashing red
  const activeFault = session.pack.faults.find(
    (f) => session.nodeStates[f.nodeId]?.status === "fault"
  );

  if (activeFault) {
    const hasValidFix = activeFault.validFixKeywords.some((kw) =>
      lower.includes(kw.toLowerCase())
    );
    const hasWeakFix = activeFault.weakFixKeywords.some((kw) =>
      lower.includes(kw.toLowerCase())
    );

    if (hasValidFix) {
      executeResolveFault(session, activeFault.nodeId, activeFault.resolvedLabel);
      usedTools.push("resolve_fault");
      const replyText = isEnglish
        ? `Boom — fault healed! "${activeFault.resolvedLabel}" clears the red alert and locks in your mastery. Click Finish & Grade whenever you're ready for your BlindSpot Report Card.`
        : `Shabaash! Red fault heal ho gaya — "${activeFault.resolvedLabel}" bilkul solid fix hai! Ab aap Report Card dekh sakte ho ya next topic try karo.`;
      return { replyText, usedTools };
    }

    if (hasWeakFix) {
      return {
        replyText: isEnglish
          ? `Hold on — that's a hand-wave! Look at the red node: what concrete mechanism actually stops "${activeFault.code}"?`
          : activeFault.weakFixPushback,
        usedTools,
      };
    }

    return {
      replyText: isEnglish
        ? `Not quite specific enough yet — the red "${activeFault.code}" fault is still leaking! Name the exact safeguard mechanism.`
        : `Abhi bhi "${activeFault.code}" red flash kar raha hai! Thoda exact technical fix batao — kaunsa mechanism isko rokega?`,
      usedTools,
    };
  }

  // 2. Otherwise, reveal any latent non-final nodes the learner mentioned
  const nonStarterNodes = session.pack.nodes.filter((n) => !n.starter);
  const finalNode = session.pack.nodes[session.pack.nodes.length - 1];
  let revealedCount = 0;

  for (const node of nonStarterNodes) {
    if (node.id === finalNode?.id) continue; // reserve final safeguard node for after fault fix
    if (session.nodeStates[node.id]?.status !== "latent") continue;
    const matched = node.keywords.some((kw) => lower.includes(kw.toLowerCase()));
    if (matched) {
      executeRevealStep(session, node.id);
      usedTools.push("reveal_step");
      revealedCount += 1;
    }
  }

  // If the learner gave a decent multi-word explanation on turn 1, ensure at least 1 core node lights up
  const coreNodes = nonStarterNodes.filter((n) => n.id !== finalNode?.id);
  const verifiedCoreCount = coreNodes.filter(
    (n) => session.nodeStates[n.id]?.status !== "latent"
  ).length;

  if (verifiedCoreCount === 0 && learnerUtterance.trim().split(/\s+/).length >= 6 && coreNodes[0]) {
    executeRevealStep(session, coreNodes[0].id);
    usedTools.push("reveal_step");
    revealedCount += 1;
  }

  // 3. Check if core path is mapped (or learner already explained 1+ core nodes) -> INJECT BLINDSPOT FAULT!
  const updatedVerifiedCore = coreNodes.filter(
    (n) => session.nodeStates[n.id]?.status !== "latent"
  ).length;

  const firstUnresolvedFault = session.pack.faults.find(
    (f) => session.nodeStates[f.nodeId]?.status !== "resolved"
  );

  if (firstUnresolvedFault && updatedVerifiedCore >= 1) {
    // Check if the learner ALREADY preemptively solved the fault in the same utterance!
    const alreadySolved = firstUnresolvedFault.validFixKeywords.some((kw) =>
      lower.includes(kw.toLowerCase())
    );
    if (alreadySolved) {
      executeResolveFault(
        session,
        firstUnresolvedFault.nodeId,
        firstUnresolvedFault.resolvedLabel
      );
      usedTools.push("resolve_fault");
      return {
        replyText: isEnglish
          ? `Whoa, you even anticipated the edge case! "${firstUnresolvedFault.resolvedLabel}" is locked in green. Ready for your Report Card!`
          : `Wah, aapne toh pehle hi edge case pakad liya! "${firstUnresolvedFault.resolvedLabel}" green lock ho gaya — mast mastery!`,
        usedTools,
      };
    }

    const injected = executeInjectFault(
      session,
      firstUnresolvedFault.nodeId,
      firstUnresolvedFault.id
    );
    usedTools.push("inject_fault");
    return {
      replyText: injected.challenge,
      usedTools,
    };
  }

  // 4. Prompt learner to continue building the mental model
  if (revealedCount > 0) {
    return {
      replyText: isEnglish
        ? "Good! That component just lit up on the whiteboard. What happens next when that step runs?"
        : "Badhiya! Screen pe node light up ho gaya. Ab aage batao — agla component kya karta hai?",
      usedTools,
    };
  }

  return {
    replyText: isEnglish
      ? `Walk me through the concrete steps of "${session.pack.title}" — ${session.pack.promptHint}`
      : `"${session.pack.title}" ka flow step-by-step batao — ${session.pack.promptHint}`,
    usedTools,
  };
}
