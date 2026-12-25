"use client";

import { useMemo } from "react";
import {
  Background,
  BackgroundVariant,
  Controls,
  ReactFlow,
  type EdgeTypes,
  type NodeTypes,
} from "@xyflow/react";
import { AlertTriangle, CheckCircle2, Play, Sparkles } from "lucide-react";
import type { DemoStep, SessionState } from "@/types/blindspot";
import { BlueprintNode, type BlueprintFlowNode } from "./BlueprintNode";
import { PacketEdge, type PacketFlowEdge } from "./PacketEdge";

const nodeTypes: NodeTypes = {
  blueprint: BlueprintNode,
};

const edgeTypes: EdgeTypes = {
  packet: PacketEdge,
};

interface WhiteboardCanvasProps {
  session: SessionState;
  isProcessing: boolean;
  onRunDemoStep: (step: DemoStep) => void;
}

export function WhiteboardCanvas({
  session,
  isProcessing,
  onRunDemoStep,
}: WhiteboardCanvasProps) {
  const nodes: BlueprintFlowNode[] = useMemo(
    () =>
      session.pack.nodes.map((bpNode) => {
        const runtime = session.nodeStates[bpNode.id];
        return {
          id: bpNode.id,
          type: "blueprint",
          position: bpNode.position,
          draggable: true,
          data: {
            label: bpNode.label,
            sublabel: bpNode.sublabel,
            category: bpNode.category,
            status: runtime?.status ?? "latent",
            faultCode: runtime?.faultCode,
            faultBanner: runtime?.faultBanner,
            resolvedLabel: runtime?.resolvedLabel,
          },
        };
      }),
    [session.pack.nodes, session.nodeStates]
  );

  const edges: PacketFlowEdge[] = useMemo(
    () =>
      session.pack.edges.map((bpEdge) => ({
        id: bpEdge.id,
        source: bpEdge.source,
        target: bpEdge.target,
        type: "packet",
        data: {
          label: bpEdge.label,
          active: session.activeEdges.includes(bpEdge.id),
          leaking: session.leakingEdges.includes(bpEdge.id),
        },
      })),
    [session.pack.edges, session.activeEdges, session.leakingEdges]
  );

  const activeFault = Object.values(session.nodeStates).find((n) => n.status === "fault");
  const allHealed =
    session.pack.faults.length > 0 &&
    session.pack.faults.every((f) => session.nodeStates[f.nodeId]?.status === "resolved");

  return (
    <div className="relative flex-1 h-full w-full overflow-hidden bg-[#090B0F]">
      {/* Top Floating Mission & Quick-Demo Strip */}
      <div className="pointer-events-none absolute top-3 left-3 right-3 z-10 flex flex-wrap items-start justify-between gap-2">
        <div className="pointer-events-auto max-w-xl rounded-lg border border-[#222A38] bg-[#11151C]/92 px-3.5 py-2.5 backdrop-blur-sm">
          <div className="flex items-center gap-2">
            <span className="rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-amber-300">
              {session.pack.domain}
            </span>
            <h1 className="text-sm font-semibold text-slate-100">
              {session.pack.title}
            </h1>
            <span className="font-mono text-[10px] text-slate-500">
              rev.{session.revision}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-400 leading-relaxed">
            {activeFault ? (
              <span className="inline-flex items-center gap-1.5 text-red-300 font-medium">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                BlindSpot Active ({activeFault.faultCode}): Explain how to fix the flashing red node!
              </span>
            ) : allHealed ? (
              <span className="inline-flex items-center gap-1.5 text-emerald-300 font-medium">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                Mental model stress-tested & healed. Click Finish &amp; Grade to view your Report Card.
              </span>
            ) : (
              session.pack.tagline
            )}
          </p>
        </div>

        {/* 1-Click Guided Stress-Test Triggers (great for silent testing & stage backup) */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 rounded-lg border border-[#222A38] bg-[#11151C]/92 p-1.5 backdrop-blur-sm">
          <span className="inline-flex items-center gap-1 px-1.5 font-mono text-[10px] text-slate-400">
            <Sparkles className="h-3 w-3 text-amber-400" />
            QUICK TEST:
          </span>
          {session.pack.demoSteps.map((step, idx) => (
            <button
              key={idx}
              type="button"
              disabled={isProcessing}
              onClick={() => onRunDemoStep(step)}
              className="inline-flex items-center gap-1 rounded border border-[#2B3548] bg-[#171C26] px-2 py-1 text-[11px] font-medium text-slate-200 transition hover:border-amber-500/60 hover:bg-[#1E2533] hover:text-white disabled:opacity-45 cursor-pointer"
              title={`Simulate speaking: "${step.utterance}"`}
            >
              <Play className="h-2.5 w-2.5 text-amber-400" />
              {step.label}
            </button>
          ))}
        </div>
      </div>

      {/* React Flow Interactive Architectural Whiteboard */}
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        fitView
        fitViewOptions={{ padding: 0.28, maxZoom: 1.05 }}
        minZoom={0.45}
        maxZoom={1.6}
        proOptions={{ hideAttribution: true }}
        nodesConnectable={false}
        elementsSelectable={true}
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={22}
          size={1.2}
          color="#1E2636"
        />
        <Controls position="bottom-left" showInteractive={false} />
      </ReactFlow>
    </div>
  );
}
