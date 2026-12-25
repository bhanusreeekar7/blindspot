"use client";

import { useState } from "react";
import { Check, Copy, Play, X } from "lucide-react";
import {
  buildSamvaadFitnessPrompt,
  buildSamvaadToolManifest,
} from "@/lib/samvaad-tools";
import type { LiveHubState } from "@/types/app";

interface SamvaadDrawerProps {
  isOpen: boolean;
  hubState: LiveHubState;
  onClose: () => void;
}

export function SamvaadDrawer({ isOpen, hubState, onClose }: SamvaadDrawerProps) {
  const [copied, setCopied] = useState<string | null>(null);
  const [webhookStatus, setWebhookStatus] = useState<string | null>(null);

  if (!isOpen) return null;

  const origin =
    typeof window !== "undefined" ? window.location.origin : "https://your-domain.com";
  const prompt = buildSamvaadFitnessPrompt(hubState);
  const manifest = buildSamvaadToolManifest(origin);

  const copy = async (key: string, val: string) => {
    await navigator.clipboard.writeText(val);
    setCopied(key);
    setTimeout(() => setCopied(null), 1600);
  };

  const fireTestTool = async (payload: Record<string, unknown>) => {
    setWebhookStatus("Calling webhook…");
    const res = await fetch("/api/samvaad/tool", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    setWebhookStatus(
      `HTTP ${res.status} · ${data.webhook_latency_ms} ms · rev ${data.revision ?? hubState.revision}`
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[var(--color-bg-backdrop)] p-0 sm:p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="samvaad-drawer-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[85dvh] w-full max-w-lg flex-col rounded-t-[24px] sm:rounded-[24px] bg-[var(--color-bg-surface)] overflow-hidden shadow-elevated">
        <div className="flex items-center justify-between border-b border-[var(--color-border-subtle)] px-6 py-4">
          <div>
            <h2
              id="samvaad-drawer-title"
              className="text-base font-semibold leading-[1.25] text-[var(--color-text-primary)]"
            >
              Voice agent settings
            </h2>
            <p className="mt-0.5 text-xs text-[var(--color-text-muted)]">
              Sarvam Samvaad HTTPS tool webhook configuration
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close voice agent settings"
            className="btn-press flex h-9 w-9 items-center justify-center rounded-[10px] text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-raised)] cursor-pointer"
          >
            <X className="h-[18px] w-[18px]" strokeWidth={1.75} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain px-6 py-5 space-y-5 text-xs">
          <div className="rounded-[12px] bg-[var(--color-bg-page)] p-4">
            <div className="text-sm font-medium text-[var(--color-text-primary)]">
              Test live webhook sync
            </div>
            <div className="mt-1 font-mono text-xs tabular-nums text-[var(--color-text-muted)]">
              {webhookStatus || "POST /api/samvaad/tool broadcasts updates to this studio over SSE"}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  void fireTestTool({
                    action: "log_set",
                    exercise: "Incline Dumbbell Press",
                    weight_kg: 24,
                    reps: 10,
                  })
                }
                className="btn-press inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[var(--color-accent-solid)] ps-3 pe-3.5 text-xs font-medium text-[var(--color-text-on-ink)] hover:bg-[var(--color-accent-hover)] cursor-pointer"
              >
                <Play className="h-3.5 w-3.5 translate-x-[0.5px]" strokeWidth={1.75} />
                Log test set
              </button>
              <button
                type="button"
                onClick={() =>
                  void fireTestTool({
                    action: "switch_profile",
                    goal: "diabetic_parent",
                  })
                }
                className="btn-press inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-[var(--color-border-input)] bg-[var(--color-bg-surface)] ps-3 pe-3.5 text-xs font-medium text-[var(--color-text-primary)] cursor-pointer"
              >
                <Play className="h-3.5 w-3.5 translate-x-[0.5px]" strokeWidth={1.75} />
                Switch to low sugar
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-[var(--color-text-primary)]">
                Agent system prompt
              </span>
              <button
                type="button"
                onClick={() => void copy("prompt", prompt)}
                className="btn-press inline-flex h-8 items-center gap-1.5 rounded-[8px] bg-[var(--color-bg-raised)] px-2.5 text-xs font-medium text-[var(--color-text-primary)] cursor-pointer"
              >
                {copied === "prompt" ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[var(--color-status-positive)]" strokeWidth={2} />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
                    Copy
                  </>
                )}
              </button>
            </div>
            <pre className="max-h-36 overflow-auto overscroll-contain rounded-[12px] border border-[var(--color-border-subtle)] bg-[var(--color-bg-page)] p-3.5 font-mono text-xs leading-[1.5] text-[var(--color-text-secondary)] whitespace-pre-wrap">
              {prompt}
            </pre>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-[var(--color-text-primary)]">
                HTTPS tool schemas
              </span>
              <button
                type="button"
                onClick={() => void copy("tools", JSON.stringify(manifest, null, 2))}
                className="btn-press inline-flex h-8 items-center gap-1.5 rounded-[8px] bg-[var(--color-bg-raised)] px-2.5 text-xs font-medium text-[var(--color-text-primary)] cursor-pointer"
              >
                {copied === "tools" ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[var(--color-status-positive)]" strokeWidth={2} />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
                    Copy JSON
                  </>
                )}
              </button>
            </div>
            <pre className="max-h-40 overflow-auto overscroll-contain rounded-[12px] border border-[var(--color-border-subtle)] bg-[var(--color-bg-page)] p-3.5 font-mono text-xs leading-[1.5] text-[var(--color-text-secondary)] whitespace-pre-wrap">
              {JSON.stringify(manifest, null, 2)}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}
