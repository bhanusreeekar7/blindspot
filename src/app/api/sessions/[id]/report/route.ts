import { NextRequest, NextResponse } from "next/server";
import { getSession, setSessionReport, updateRubricScores } from "@/lib/session-store";
import { generateReportWith105B, scoreRubricWithPrism } from "@/lib/sarvam-client";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const session = getSession(id);
  if (!session) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 });
  }

  // Final Prism calibration pass before grading
  const prism = await scoreRubricWithPrism(session);
  updateRubricScores(session, prism.scores, prism.source, prism.latencyMs);

  const report = await generateReportWith105B(session);
  setSessionReport(session, report);

  return NextResponse.json({ ok: true, report, session });
}
