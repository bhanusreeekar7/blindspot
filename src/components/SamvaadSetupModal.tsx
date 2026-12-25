"use client";

import { useState } from "react";
import { Check, Copy, Play, Radio, X } from "lucide-react";
import type { SessionState } from "@/types/blindspot";
import { buildSamvaadBlueprintPrompt, buildSamvaadTools } from "@/lib/samvaad-config";

interface SamvaadSetupModalProps {
  isOpen: boolean;
  session: SessionState;
  mode: "demo" | "sarvam-live" | "samvaad-agent";
  onClose: () => void;
}

export function SamvaadSetupModal({
  isOpen,
  session,
  mode,
  onClose,
}: SamvaadSetupModalProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<string | null>(null);

  if (!isOpen) return null;

  const origin =
    typeof window !== "undefined" ? window.location.origin : "https://your-domain.vercel.app";
  const systemPrompt = buildSamvaadBlueprintPrompt(session.pack, session.id);
  const tools = buildSamvaadTools(origin, session.pack, session.id);

  const copyText = async (key: string, value: string) => {
    await navigator.clipboard.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const fireLiveWebhookTest = async () => {
    const fault = session.pack.faults[0];
    if (!fault) return;
    setTestResult("Firing POST /api/samvaad/tool...");
    const res = await fetch("/api/samvaad/tool", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        session_id: session.id,
        action: "inject_fault",
        node_id: fault.nodeId,
        fault_id: fault.id,
      }),
    });
    const data = await res.json();
    setTestResult(
      `HTTP ${res.status} · ${data.webhook_latency_ms}ms · Canvas updated via SSE (rev.${data.revision})`
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="samvaad-setup-title"
    >
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col rounded-xl border border-[#263042] bg-[#11151C] overflow-hidden">
        <div className="flex items-start justify-between gap-3 border-b border-[#222A38] px-5 py-4">
          <div>
            <div className="flex items-center gap-2">
              <Radio className="h-3.5 w-3.5 text-emerald-400" />
              <span className="font-mono text-[10px] uppercase tracking-wider text-emerald-400">
                Sarvam Voice Agents (Samvaad) · Active Session {session.id}
              </span>
            </div>
            <h2 id="samvaad-setup-title" className="mt-0.5 text-base font-semibold text-slate-100">
              Connect Your Indus API Key &amp; Samvaad HTTPS Tools
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close setup modal"
            className="rounded p-1 text-slate-400 hover:bg-[#1C2331] hover:text-slate-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4 text-xs">
          {/* Status Banner */}
          <div className="rounded-lg border border-[#222A38] bg-[#0B0E14] p-3">
            <div className="font-medium text-slate-200">
              Current Engine:{" "}
              <span className="font-mono text-amber-300 uppercase">{mode}</span>
            </div>
            <p className="mt-1 text-slate-400 leading-relaxed">
              Add <code className="text-emerald-300">SARVAM_API_KEY</code> in{" "}
              <code className="text-slate-200">.env.local</code> to unlock live{" "}
              <strong>Saaras v4 + Sarvam 105B + Sarvam Prism + Bulbul v4 + Document AI</strong>{" "}
              immediately. Optionally add{" "}
              <code className="text-emerald-300">NEXT_PUBLIC_SAMVAAD_APP_ID</code> and paste the
              3 HTTPS tool webhooks below into your Sarvam Samvaad dashboard for the real-time
              WebSocket voice widget.
            </p>
          </div>

          {/* Live <50ms Webhook Verifier */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-950/15 px-3.5 py-2.5">
            <div>
              <div className="font-medium text-amber-200">Test Live Samvaad Webhook → SSE</div>
              <div className="font-mono text-[10px] text-slate-400">
                {testResult || "Verify <50ms canvas fault injection via POST /api/samvaad/tool"}
              </div>
            </div>
            <button
              type="button"
              onClick={fireLiveWebhookTest}
              className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/60 bg-amber-500/20 px-3 py-1.5 font-mono text-[11px] font-semibold text-amber-200 hover:bg-amber-500/30 cursor-pointer"
            >
              <Play className="h-3 w-3" />
              Fire inject_fault()
            </button>
          </div>

          {/* System Prompt */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="font-mono text-[11px] font-semibold text-slate-300">
                1. Samvaad Agent System Prompt ({session.pack.title})
              </span>
              <button
                type="button"
                onClick={() => copyText("prompt", systemPrompt)}
                className="inline-flex items-center gap-1 rounded border border-[#2A3344] bg-[#161C27] px-2 py-1 font-mono text-[10px] text-slate-300 hover:text-white cursor-pointer"
              >
                {copiedKey === "prompt" ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-400" /> Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" /> Copy Prompt
                  </>
                )}
              </button>
            </div>
            <pre className="max-h-40 overflow-auto rounded-lg border border-[#222A38] bg-[#090B0F] p-3 font-mono text-[11px] text-slate-300 whitespace-pre-wrap">
              {systemPrompt}
            </pre>
          </div>

          {/* 3 Strict-Enum HTTPS Tool Webhooks */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="font-mono text-[11px] font-semibold text-slate-300">
                2. Samvaad HTTPS Tool Definitions (3 Strict-Enum Webhooks)
              </span>
              <button
                type="button"
                onClick={() => copyText("tools", JSON.stringify(tools, null, 2))}
                className="inline-flex items-center gap-1 rounded border border-[#2A3344] bg-[#161C27] px-2 py-1 font-mono text-[10px] text-slate-300 hover:text-white cursor-pointer"
              >
                {copiedKey === "tools" ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-400" /> Copied JSON
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" /> Copy JSON
                  </>
                )}
              </button>
            </div>
            <pre className="max-h-48 overflow-auto rounded-lg border border-[#222A38] bg-[#090B0F] p-3 font-mono text-[11px] text-emerald-200/90 whitespace-pre-wrap">
              {JSON.stringify(tools, null, 2)}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}
