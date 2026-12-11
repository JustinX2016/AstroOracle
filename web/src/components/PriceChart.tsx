import React, { useMemo, useState } from "react";
import type { HistoryRound } from "../types/oracle";
import { formatFixed, formatUnixTime } from "../lib/format";

interface PriceChartProps {
  rounds: HistoryRound[];
  decimals: number;
  twapRaw?: number;
  hasTwap?: boolean;
  pullPriceRaw?: number;
}

export const PriceChart: React.FC<PriceChartProps> = ({
  rounds,
  decimals,
  twapRaw,
  hasTwap,
  pullPriceRaw,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const ordered = useMemo(() => [...rounds].reverse(), [rounds]);

  const width = 560;
  const height = 210;
  const padL = 12;
  const padR = 78;
  const padT = 16;
  const padB = 26;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const { maxVal, span, points, areaPath, linePath, twapY, pullY } = useMemo(() => {
    if (ordered.length === 0) {
      return {
        minVal: 0,
        maxVal: 1,
        span: 1,
        points: [],
        areaPath: "",
        linePath: "",
        twapY: null as number | null,
        pullY: null as number | null,
      };
    }
    const vals = ordered.map((r) => r.price);
    if (hasTwap && twapRaw && twapRaw > 0) {
      vals.push(twapRaw);
    }
    if (pullPriceRaw && pullPriceRaw > 0) {
      vals.push(pullPriceRaw);
    }
    const rawMin = Math.min(...vals);
    const rawMax = Math.max(...vals);
    const pad = Math.max(rawMax - rawMin, Math.max(1, rawMax * 0.002)) * 0.28;
    const minV = Math.max(0, rawMin - pad);
    const maxV = rawMax + pad;
    const sp = Math.max(1, maxV - minV);

    const pts = ordered.map((r, i) => {
      const x =
        ordered.length === 1
          ? padL + plotW / 2
          : padL + (i / (ordered.length - 1)) * plotW;
      const y = padT + plotH - ((r.price - minV) / sp) * plotH;
      return { x, y, round: r };
    });

    const line = pts
      .map((p, idx) => `${idx === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(" ");
    const baseLine = padT + plotH;
    const area =
      pts.length > 0
        ? `${line} L ${pts[pts.length - 1].x.toFixed(1)} ${baseLine} L ${pts[0].x.toFixed(1)} ${baseLine} Z`
        : "";

    let tY: number | null = null;
    if (hasTwap && twapRaw && twapRaw > 0) {
      tY = padT + plotH - ((twapRaw - minV) / sp) * plotH;
    }

    let pY: number | null = null;
    if (pullPriceRaw && pullPriceRaw > 0) {
      pY = padT + plotH - ((pullPriceRaw - minV) / sp) * plotH;
    }

    return {
      minVal: minV,
      maxVal: maxV,
      span: sp,
      points: pts,
      areaPath: area,
      linePath: line,
      twapY: tY,
      pullY: pY,
    };
  }, [ordered, twapRaw, hasTwap, pullPriceRaw, plotW, plotH]);

  if (ordered.length === 0) {
    return (
      <div className="chart-empty">
        <div className="chart-empty-title">No historical rounds in RingBuffer yet</div>
        <div className="chart-empty-sub">
          Push signed M-of-N observations or execute a Pull update to record on-chain rounds.
        </div>
      </div>
    );
  }

  const activePoint =
    hoverIdx !== null && points[hoverIdx] ? points[hoverIdx] : points[points.length - 1];
  const latestOnChainPrice = ordered[ordered.length - 1]?.price ?? 0;
  const pullDiffBps =
    pullPriceRaw && pullPriceRaw > 0 && latestOnChainPrice > 0
      ? Math.round(((pullPriceRaw - latestOnChainPrice) * 10000) / latestOnChainPrice)
      : null;

  const yTicks = [0, 0.5, 1].map((ratio) => ({
    val: maxVal - ratio * span,
    y: padT + ratio * plotH,
  }));

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (points.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * width;
    let bestIdx = 0;
    let bestDist = Infinity;
    points.forEach((p, idx) => {
      const dist = Math.abs(p.x - relX);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = idx;
      }
    });
    setHoverIdx(bestIdx);
  };

  return (
    <div className="chart-shell" onMouseLeave={() => setHoverIdx(null)}>
      <div className="chart-readout">
        <div>
          <span className="chart-readout-label">
            {hoverIdx !== null ? `Round #${activePoint.round.round_id}` : "Latest On-Chain Round"}
          </span>
          <div className="chart-readout-price mono">
            ${formatFixed(activePoint.round.price, decimals)}
          </div>
        </div>
        <div style={{ textAlign: "right" }}>
          <div className="chart-readout-meta mono">
            Block #{activePoint.round.block_height.toLocaleString()}
          </div>
          <div className="chart-readout-sub">
            {formatUnixTime(activePoint.round.timestamp)} · {activePoint.round.signer_count} sigs
          </div>
          {pullDiffBps !== null && pullPriceRaw && (
            <div className="mono small" style={{ color: "#22d3ee", marginTop: 2 }}>
              Pull ${formatFixed(pullPriceRaw, decimals)} ({pullDiffBps >= 0 ? "+" : ""}
              {pullDiffBps} bps)
            </div>
          )}
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="chart-svg"
        onMouseMove={handleMouseMove}
      >
        <defs>
          <linearGradient id="astroAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0847f7" stopOpacity="0.34" />
            <stop offset="85%" stopColor="#0847f7" stopOpacity="0.02" />
            <stop offset="100%" stopColor="#0847f7" stopOpacity="0" />
          </linearGradient>
        </defs>

        {yTicks.map((t, i) => (
          <g key={i}>
            <line
              x1={padL}
              y1={t.y}
              x2={width - padR}
              y2={t.y}
              stroke="rgba(148,163,184,0.12)"
              strokeDasharray="3 4"
            />
            <text
              x={width - padR + 8}
              y={t.y + 3.5}
              fill="#64748b"
              fontSize="10"
              fontFamily="JetBrains Mono, monospace"
            >
              ${formatFixed(t.val, decimals)}
            </text>
          </g>
        ))}

        {twapY !== null && (
          <g>
            <line
              x1={padL}
              y1={twapY}
              x2={width - padR}
              y2={twapY}
              stroke="rgba(16,185,129,0.55)"
              strokeDasharray="4 4"
              strokeWidth="1.2"
            />
            <text
              x={padL + 4}
              y={twapY - 5}
              fill="#34d399"
              fontSize="9.5"
              fontFamily="JetBrains Mono, monospace"
            >
              TWAP
            </text>
          </g>
        )}

        {pullY !== null && (
          <g>
            <line
              x1={padL}
              y1={pullY}
              x2={width - padR}
              y2={pullY}
              stroke="rgba(34,211,238,0.68)"
              strokeDasharray="5 3"
              strokeWidth="1.25"
            />
            <text
              x={width - padR - 4}
              y={pullY - 5}
              textAnchor="end"
              fill="#22d3ee"
              fontSize="9.5"
              fontFamily="JetBrains Mono, monospace"
            >
              PULL
            </text>
          </g>
        )}

        {points.length > 1 && <path d={areaPath} fill="url(#astroAreaGrad)" />}
        {points.length > 1 && (
          <path
            d={linePath}
            fill="none"
            stroke="#3b82f6"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {activePoint && (
          <line
            x1={activePoint.x}
            y1={padT}
            x2={activePoint.x}
            y2={padT + plotH}
            stroke="rgba(59,130,246,0.4)"
            strokeDasharray="2 3"
          />
        )}

        {points.map((p, idx) => {
          const isActive = activePoint.round.round_id === p.round.round_id;
          return (
            <g key={p.round.round_id || idx}>
              {isActive && (
                <circle cx={p.x} cy={p.y} r="7" fill="rgba(8,71,247,0.22)" />
              )}
              <circle
                cx={p.x}
                cy={p.y}
                r={isActive ? 4 : 2.6}
                fill={isActive ? "#60a5fa" : "#0847f7"}
                stroke="#09090c"
                strokeWidth="1.5"
              />
            </g>
          );
        })}

        <text
          x={padL}
          y={height - 6}
          fill="#64748b"
          fontSize="10"
          fontFamily="JetBrains Mono, monospace"
        >
          #{ordered[0].round_id} · {formatUnixTime(ordered[0].timestamp)}
        </text>
        {ordered.length > 1 && (
          <text
            x={width - padR}
            y={height - 6}
            textAnchor="end"
            fill="#64748b"
            fontSize="10"
            fontFamily="JetBrains Mono, monospace"
          >
            #{ordered[ordered.length - 1].round_id} ·{" "}
            {formatUnixTime(ordered[ordered.length - 1].timestamp)}
          </text>
        )}
      </svg>
    </div>
  );
};
