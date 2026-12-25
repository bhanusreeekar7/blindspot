"use client";

import { memo } from "react";
import {
  BaseEdge,
  EdgeLabelRenderer,
  getSmoothStepPath,
  type Edge,
  type EdgeProps,
} from "@xyflow/react";

export interface PacketEdgeData extends Record<string, unknown> {
  label?: string;
  active: boolean;
  leaking: boolean;
}

export type PacketFlowEdge = Edge<PacketEdgeData, "packet">;

function PacketEdgeComponent({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
}: EdgeProps<PacketFlowEdge>) {
  const [edgePath, labelX, labelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    borderRadius: 12,
  });

  const active = Boolean(data?.active);
  const leaking = Boolean(data?.leaking);

  const strokeColor = leaking
    ? "#EF4444"
    : active
      ? "#10B981"
      : "#2B3548";

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        style={{
          stroke: strokeColor,
          strokeWidth: leaking ? 2.5 : active ? 2 : 1.5,
          strokeDasharray: active || leaking ? undefined : "5 5",
          transition: "stroke 250ms ease",
        }}
      />

      {/* Animated SVG traffic packets */}
      {(active || leaking) && (
        <>
          <circle r={leaking ? 4.5 : 3.5} fill={leaking ? "#FCA5A5" : "#6EE7B7"}>
            <animateMotion dur={leaking ? "1.05s" : "2.1s"} repeatCount="indefinite" path={edgePath} />
          </circle>
          {leaking && (
            <circle r={3.5} fill="#EF4444">
              <animateMotion
                dur="1.05s"
                begin="0.52s"
                repeatCount="indefinite"
                path={edgePath}
              />
            </circle>
          )}
        </>
      )}

      {data?.label && (
        <EdgeLabelRenderer>
          <div
            style={{
              position: "absolute",
              transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
              pointerEvents: "none",
            }}
            className={`rounded border px-1.5 py-0.5 font-mono text-[10px] whitespace-nowrap transition-colors ${
              leaking
                ? "border-red-500/70 bg-red-950/95 text-red-200 font-semibold"
                : active
                  ? "border-emerald-500/40 bg-[#0D1A16]/95 text-emerald-200"
                  : "border-slate-800 bg-[#0D1118]/90 text-slate-500"
            }`}
          >
            {leaking ? `⚠ ${data.label}` : data.label}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

export const PacketEdge = memo(PacketEdgeComponent);
