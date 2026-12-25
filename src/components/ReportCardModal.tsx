"use client";

import { AlertTriangle, Award, CheckCircle2, RotateCcw, Sparkles, X } from "lucide-react";
import type { BlindSpotReport } from "@/types/blindspot";

interface ReportCardModalProps {
  report: BlindSpotReport | null;
  topicTitle: string;
  onClose: () => void;
  onRetry: () => void;
}

export function ReportCardModal({
  report,
  topicTitle,
  onClose,
  onRetry,
}: ReportCardModalProps) {
  if (!report) return null;

  const gradeStyle =
    report.grade === "S" || report.grade === "A"
      ? "border-emerald-500/60 bg-emerald-950/70 text-emerald-300"
      : report.grade === "B"
        ? "border-amber-500/60 bg-amber-950/60 text-amber-300"
        : "border-red-500/60 bg-red-950/60 text-red-300";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-card-title"
    >
      <div className="w-full max-w-lg rounded-xl border border-[#263042] bg-[#11151C] p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-12 w-12 items-center justify-center rounded-lg border font-mono text-2xl font-bold ${gradeStyle}`}
            >
              {report.grade}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-[10px] uppercase tracking-wider text-amber-400">
                  BlindSpot Report Card
                </span>
                <span className="rounded border border-[#253044] bg-[#171D28] px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                  {report.generatedBy}
                </span>
              </div>
              <h2 id="report-card-title" className="text-base font-semibold text-slate-100">
                {topicTitle} · {report.overallMastery}% Mastery
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close report card"
            className="rounded p-1 text-slate-400 hover:bg-[#1C2331] hover:text-slate-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 text-xs text-slate-300 leading-relaxed">{report.summary}</p>

        {/* Faults Caught vs Resolved */}
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="rounded-lg border border-[#222A38] bg-[#0B0E14] p-3">
            <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-red-300 mb-1.5">
              <AlertTriangle className="h-3 w-3" />
              BlindSpots Triggered
            </div>
            <ul className="space-y-1 text-xs text-slate-300">
              {report.blindSpotsCaught.map((item, idx) => (
                <li key={idx}>• {item}</li>
              ))}
            </ul>
          </div>

          <div className="rounded-lg border border-[#222A38] bg-[#0B0E14] p-3">
            <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-emerald-300 mb-1.5">
              <CheckCircle2 className="h-3 w-3" />
              Healed On-Air
            </div>
            {report.blindSpotsResolved.length > 0 ? (
              <ul className="space-y-1 text-xs text-emerald-200">
                {report.blindSpotsResolved.map((item, idx) => (
                  <li key={idx}>✓ {item}</li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-slate-500">
                No faults resolved yet — retry and defend the flashing red node!
              </p>
            )}
          </div>
        </div>

        {/* 3-Bullet Revision Card */}
        <div className="mt-4 rounded-lg border border-[#222A38] bg-[#0B0E14] p-3.5">
          <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-amber-300 mb-2">
            <Award className="h-3.5 w-3.5" />
            3-Line Revision Card
          </div>
          <ul className="space-y-1.5 text-xs text-slate-300 leading-relaxed">
            {report.revisionBullets.map((b, i) => (
              <li key={i} className="flex gap-2">
                <span className="font-mono text-slate-500">{i + 1}.</span>
                <span>{b}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Next Challenge */}
        <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-950/20 px-3 py-2.5 text-xs text-amber-100">
          <Sparkles className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
          <span>{report.nextChallenge}</span>
        </div>

        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-[#2A3344] px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-[#19202D] cursor-pointer"
          >
            Inspect Canvas
          </button>
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-1.5 rounded-md bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Beat Your Score
          </button>
        </div>
      </div>
    </div>
  );
}
