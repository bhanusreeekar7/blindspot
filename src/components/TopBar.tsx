"use client";

import {
  Award,
  FileUp,
  Radio,
  RotateCcw,
  Settings2,
  Timer,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { TopicPack } from "@/types/blindspot";

interface TopBarProps {
  packs: TopicPack[];
  activePackId: string;
  mode: "demo" | "sarvam-live" | "samvaad-agent";
  secondsLeft: number;
  isTimerRunning: boolean;
  isMuted: boolean;
  isGrading: boolean;
  onSelectPack: (packId: string) => void;
  onOpenPdfUpload: () => void;
  onOpenSamvaadSetup: () => void;
  onToggleMute: () => void;
  onFinishAndGrade: () => void;
  onReset: () => void;
}

function formatClock(totalSeconds: number): string {
  const s = Math.max(0, totalSeconds);
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function TopBar({
  packs,
  activePackId,
  mode,
  secondsLeft,
  isTimerRunning,
  isMuted,
  isGrading,
  onSelectPack,
  onOpenPdfUpload,
  onOpenSamvaadSetup,
  onToggleMute,
  onFinishAndGrade,
  onReset,
}: TopBarProps) {
  const isLowTime = isTimerRunning && secondsLeft <= 15;

  return (
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#222A38] bg-[#0D1016] px-4 py-2.5">
      {/* Left: Brand + Topic Pack Switcher */}
      <div className="flex flex-wrap items-center gap-3 min-w-0">
        <div className="flex items-center gap-2 shrink-0">
          <div className="relative flex h-7 w-7 items-center justify-center rounded-md border border-red-500/50 bg-red-950/40">
            <span className="h-2.5 w-2.5 rounded-full bg-red-500" />
            <span className="absolute inset-0.5 rounded border border-red-400/20" />
          </div>
          <div className="leading-none">
            <span className="text-sm font-bold tracking-tight text-slate-100">
              BlindSpot
            </span>
            <span className="ml-1.5 hidden sm:inline-block font-mono text-[10px] text-slate-500">
              FEYNMAN STRESS-TEST
            </span>
          </div>
        </div>

        <div className="hidden md:block h-5 w-px bg-[#222A38]" />

        <nav
          aria-label="Topic packs"
          className="flex items-center gap-1 overflow-x-auto max-w-full py-0.5"
        >
          {packs.map((pack) => {
            const active = pack.id === activePackId;
            return (
              <button
                key={pack.id}
                type="button"
                onClick={() => onSelectPack(pack.id)}
                className={`shrink-0 rounded-md border px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
                  active
                    ? "border-amber-500/70 bg-amber-500/12 text-amber-200"
                    : "border-transparent bg-transparent text-slate-400 hover:border-[#222A38] hover:bg-[#151A24] hover:text-slate-200"
                }`}
              >
                {pack.title}
                {pack.sourceType === "pdf" && (
                  <span className="ml-1.5 font-mono text-[10px] text-emerald-400">
                    PDF
                  </span>
                )}
              </button>
            );
          })}

          <button
            type="button"
            onClick={onOpenPdfUpload}
            className="shrink-0 inline-flex items-center gap-1.5 rounded-md border border-dashed border-[#313D52] bg-[#11151C] px-2.5 py-1 text-xs font-medium text-slate-300 transition hover:border-amber-500/60 hover:text-amber-200 cursor-pointer"
          >
            <FileUp className="h-3.5 w-3.5 text-amber-400" />
            Upload PDF
          </button>
        </nav>
      </div>

      {/* Right: Mode, 90s Timer & Controls */}
      <div className="flex items-center gap-2 shrink-0">
        {/* Sarvam Connection Pill */}
        <button
          type="button"
          onClick={onOpenSamvaadSetup}
          className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-[11px] transition cursor-pointer ${
            mode === "samvaad-agent"
              ? "border-emerald-500/50 bg-emerald-950/50 text-emerald-300"
              : mode === "sarvam-live"
                ? "border-amber-500/50 bg-amber-950/40 text-amber-300"
                : "border-[#2A3344] bg-[#141923] text-slate-300 hover:border-slate-500"
          }`}
          title="Inspect Sarvam Voice Agent (Samvaad) setup & live webhook tools"
        >
          <Radio
            className={`h-3 w-3 ${
              mode === "demo" ? "text-slate-400" : "text-emerald-400 animate-pulse"
            }`}
          />
          {mode === "samvaad-agent"
            ? "SAMVAAD LIVE"
            : mode === "sarvam-live"
              ? "SARVAM API LIVE"
              : "DEMO MODE"}
        </button>

        {/* 90-Second Session Budget Cap Timer */}
        <div
          className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-xs ${
            isLowTime
              ? "border-red-500/70 bg-red-950/70 text-red-200"
              : "border-[#222A38] bg-[#11151C] text-slate-300"
          }`}
          title="90-second cap keeps every live Voice Agent call <= ₹5.25"
        >
          <Timer className="h-3.5 w-3.5 text-slate-400" />
          <span>{formatClock(secondsLeft)}</span>
        </div>

        <button
          type="button"
          onClick={onToggleMute}
          aria-label={isMuted ? "Unmute coach voice" : "Mute coach voice"}
          title={isMuted ? "Unmute coach voice" : "Mute coach voice"}
          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#222A38] bg-[#11151C] text-slate-300 transition hover:border-[#344056] hover:text-white cursor-pointer"
        >
          {isMuted ? <VolumeX className="h-3.5 w-3.5 text-slate-500" /> : <Volume2 className="h-3.5 w-3.5" />}
        </button>

        <button
          type="button"
          onClick={onOpenSamvaadSetup}
          aria-label="Samvaad Voice Agent Setup"
          title="Samvaad Voice Agent Webhook & Prompt Config"
          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#222A38] bg-[#11151C] text-slate-300 transition hover:border-[#344056] hover:text-white cursor-pointer"
        >
          <Settings2 className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={onReset}
          aria-label="Reset session"
          title="Reset canvas"
          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#222A38] bg-[#11151C] text-slate-300 transition hover:border-[#344056] hover:text-white cursor-pointer"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          disabled={isGrading}
          onClick={onFinishAndGrade}
          className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/50 bg-emerald-600/20 px-3 py-1.5 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-600/30 disabled:opacity-50 cursor-pointer"
        >
          <Award className="h-3.5 w-3.5" />
          {isGrading ? "Grading..." : "Finish & Grade"}
        </button>
      </div>
    </header>
  );
}
