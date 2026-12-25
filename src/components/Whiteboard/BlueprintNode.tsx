"use client";

import { memo } from "react";
import { Handle, Position, type NodeProps, type Node } from "@xyflow/react";
import {
  AlertTriangle,
  CheckCircle2,
  CircleDashed,
  Cpu,
  Database,
  Dna,
  Globe,
  Laptop,
  Layers,
  ShieldCheck,
  Zap,
} from "lucide-react";
import type { NodeCategory, NodeRuntimeStatus } from "@/types/blindspot";

export interface BlueprintNodeData extends Record<string, unknown> {
  label: string;
  sublabel: string;
  category: NodeCategory;
  status: NodeRuntimeStatus;
  faultCode?: string;
  faultBanner?: string;
  resolvedLabel?: string;
}

export type BlueprintFlowNode = Node<BlueprintNodeData, "blueprint">;

const CATEGORY_META: Record<
  NodeCategory,
  { tag: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  client: { tag: "CLIENT", Icon: Laptop },
  compute: { tag: "COMPUTE", Icon: Cpu },
  cache: { tag: "CACHE", Icon: Zap },
  database: { tag: "STORAGE", Icon: Database },
  security: { tag: "GUARD", Icon: ShieldCheck },
  network: { tag: "NETWORK", Icon: Globe },
  biology: { tag: "BIO", Icon: Dna },
  concept: { tag: "CONCEPT", Icon: Layers },
};

function BlueprintNodeComponent({ data }: NodeProps<BlueprintFlowNode>) {
  const { tag, Icon } = CATEGORY_META[data.category] ?? CATEGORY_META.concept;
  const status = data.status;

  const containerStyle =
    status === "fault"
      ? "border-red-500 bg-[#1B1014] animate-fault-ring"
      : status === "resolved"
        ? "border-emerald-400/90 bg-[#0D1A16] shadow-[0_0_24px_rgba(16,185,129,0.16)]"
        : status === "verified"
          ? "border-emerald-500/60 bg-[#101820]"
          : "border-dashed border-slate-700/80 bg-[#0D1118]/90 opacity-70";

  return (
    <div
      className={`relative w-[224px] rounded-lg border px-3.5 py-3 transition-all duration-300 ${containerStyle}`}
      role="group"
      aria-label={`${data.label} — ${status}`}
    >
      <Handle
        type="target"
        position={Position.Left}
        className="!h-2.5 !w-2.5 !border-2 !border-[#090B0F] !bg-slate-500"
      />
      <Handle
        type="source"
        position={Position.Right}
        className="!h-2.5 !w-2.5 !border-2 !border-[#090B0F] !bg-slate-500"
      />

      {/* Top row: category + explicit state pill */}
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <span className="inline-flex items-center gap-1 font-mono text-[10px] tracking-wider text-slate-400">
          <Icon className="h-3 w-3 text-slate-400" />
          {tag}
        </span>

        {status === "latent" && (
          <span className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900/90 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
            <CircleDashed className="h-2.5 w-2.5" />
            UNEXPLAINED
          </span>
        )}
        {status === "verified" && (
          <span className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-950/70 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300">
            <CheckCircle2 className="h-2.5 w-2.5" />
            VERIFIED
          </span>
        )}
        {status === "fault" && (
          <span className="inline-flex items-center gap-1 rounded border border-red-500/70 bg-red-950/90 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-red-300">
            <AlertTriangle className="h-2.5 w-2.5" />
            {data.faultCode || "FAULT"}
          </span>
        )}
        {status === "resolved" && (
          <span className="inline-flex items-center gap-1 rounded border border-emerald-400/70 bg-emerald-950/90 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
            <ShieldCheck className="h-2.5 w-2.5" />
            HEALED
          </span>
        )}
      </div>

      {/* Main Title */}
      <div className="text-sm font-semibold tracking-tight text-slate-100 leading-snug">
        {data.label}
      </div>
      <div className="mt-0.5 font-mono text-[11px] text-slate-400 leading-tight">
        {data.sublabel}
      </div>

      {/* Inline Fault Alert Banner */}
      {status === "fault" && data.faultBanner && (
        <div className="mt-2.5 rounded border border-red-500/60 bg-red-950/80 px-2.5 py-1.5 text-[11px] font-medium leading-snug text-red-200">
          {data.faultBanner}
        </div>
      )}

      {/* Inline Healed Confirmation */}
      {status === "resolved" && data.resolvedLabel && (
        <div className="mt-2.5 rounded border border-emerald-500/40 bg-emerald-950/60 px-2.5 py-1 text-[11px] font-mono text-emerald-200">
          ✓ {data.resolvedLabel}
        </div>
      )}
    </div>
  );
}

export const BlueprintNode = memo(BlueprintNodeComponent);
