"use client";

import { useEffect, useRef } from "react";
import { Activity, Cpu, Gauge, Terminal, Volume2 } from "lucide-react";
import type { SessionState, TranscriptEntry } from "@/types/blindspot";

interface TelemetryRailProps {
  session: SessionState;
  onReplayCoachEntry: (entry: TranscriptEntry) => void;
}

export function TelemetryRail({ session, onReplayCoachEntry }: TelemetryRailProps) {
  const transcriptEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [session.transcript.length]);

  const rubricList = Object.values(session.rubricScores);
  const avgMastery =
    rubricList.length > 0
      ? Math.round(
          (rubricList.reduce((acc, r) => acc + r.probability, 0) / rubricList.length) *
            100
        )
      : 0;
  const anyPrism = rubricList.some((r) => r.source === "prism");

  return (
    <aside
      aria-label="Sarvam Prism telemetry and live transcript"
      className="flex h-full w-full flex-col border-l border-[#222A38] bg-[#0D1016] overflow-hidden"
    >
      {/* 1. Sarvam Prism Calibrated Mastery Heatmap */}
      <section className="border-b border-[#222A38] px-4 py-3.5 shrink-0">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-1.5">
            <Gauge className="h-4 w-4 text-amber-400" />
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
              Prism Mastery Heatmap
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded border border-[#253044] bg-[#141A24] px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
              {anyPrism ? "sarvam-prism · async" : "calibrated · ready"}
            </span>
            <span className="font-mono text-sm font-bold text-slate-100">
              {avgMastery}%
            </span>
          </div>
        </div>

        <div className="space-y-2.5">
          {rubricList.map((item) => {
            const pct = Math.round(item.probability * 100);
            const barColor =
              pct >= 75
                ? "bg-emerald-500"
                : pct >= 40
                  ? "bg-amber-400"
                  : "bg-red-500/80";

            return (
              <div key={item.id}>
                <div className="flex items-center justify-between text-[11px] mb-1">
                  <span className="font-medium text-slate-300 truncate pr-2">
                    {item.label}
                  </span>
                  <span className="font-mono text-slate-400 shrink-0">
                    {item.probability.toFixed(2)}
                    {item.latencyMs ? (
                      <span className="ml-1.5 text-[10px] text-slate-500">
                        {item.latencyMs}ms
                      </span>
                    ) : null}
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#19202D]">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${barColor}`}
                    style={{ width: `${Math.max(4, pct)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 2. Live Feynman Transcript */}
      <section className="flex-1 flex flex-col min-h-0 border-b border-[#222A38]">
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-[#1A202C] shrink-0">
          <div className="flex items-center gap-1.5">
            <Activity className="h-3.5 w-3.5 text-emerald-400" />
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              Live Dialogue
            </h2>
          </div>
          <span className="font-mono text-[10px] text-slate-500">
            {session.transcript.length} turns
          </span>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2.5">
          {session.transcript.map((entry) => {
            const isLearner = entry.role === "learner";
            return (
              <div
                key={entry.id}
                className={`rounded-lg border px-3 py-2 text-xs leading-relaxed ${
                  isLearner
                    ? "ml-4 border-amber-500/30 bg-amber-950/20 text-amber-50"
                    : "mr-3 border-[#222A38] bg-[#131822] text-slate-200"
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span
                    className={`font-mono text-[10px] uppercase tracking-wider ${
                      isLearner ? "text-amber-400" : "text-emerald-400"
                    }`}
                  >
                    {isLearner ? "You" : "BlindSpot Agent"}
                  </span>
                  {!isLearner && (
                    <button
                      type="button"
                      onClick={() => onReplayCoachEntry(entry)}
                      aria-label="Replay coach voice"
                      title="Play aloud"
                      className="inline-flex items-center gap-1 font-mono text-[10px] text-slate-400 hover:text-slate-100 cursor-pointer"
                    >
                      <Volume2 className="h-3 w-3" />
                      Replay
                    </button>
                  )}
                </div>
                <p>{entry.text}</p>
              </div>
            );
          })}
          <div ref={transcriptEndRef} />
        </div>
      </section>

      {/* 3. Live Mid-Call Tool Webhook Feed */}
      <section className="h-[185px] flex flex-col shrink-0 bg-[#0A0D12]">
        <div className="flex items-center justify-between px-4 py-2 border-b border-[#1A202C] shrink-0">
          <div className="flex items-center gap-1.5">
            <Terminal className="h-3.5 w-3.5 text-slate-400" />
            <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Live Tool &amp; SSE Feed
            </h2>
          </div>
          <span className="inline-flex items-center gap-1 font-mono text-[10px] text-emerald-400">
            <Cpu className="h-2.5 w-2.5" />
            SSE CONNECTED
          </span>
        </div>

        <div className="flex-1 overflow-y-auto px-3 py-2 space-y-1.5 font-mono text-[11px]">
          {session.toolEvents.length === 0 ? (
            <div className="py-6 text-center text-slate-600">
              Waiting for voice turn or Samvaad HTTPS tool call...
            </div>
          ) : (
            session.toolEvents.map((ev) => {
              const badgeColor =
                ev.tool === "inject_fault"
                  ? "border-red-500/50 bg-red-950/70 text-red-300"
                  : ev.tool === "resolve_fault"
                    ? "border-emerald-500/50 bg-emerald-950/70 text-emerald-300"
                    : ev.tool === "prism_score"
                      ? "border-amber-500/40 bg-amber-950/50 text-amber-300"
                      : "border-slate-700 bg-slate-900 text-slate-300";

              return (
                <div
                  key={ev.id}
                  className="flex items-start justify-between gap-2 rounded border border-[#1B2230] bg-[#11151C] px-2.5 py-1.5"
                >
                  <div className="min-w-0">
                    <span
                      className={`inline-block rounded border px-1.5 py-0.2 text-[10px] font-semibold ${badgeColor}`}
                    >
                      {ev.tool}
                    </span>
                    <div className="mt-0.5 text-[10px] text-slate-400 truncate">
                      {ev.detail}
                    </div>
                  </div>
                  <span className="shrink-0 text-[10px] text-slate-500">
                    {ev.latencyMs}ms
                  </span>
                </div>
              );
            })
          )}
        </div>
      </section>
    </aside>
  );
}
