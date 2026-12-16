"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { MODEL_LAUNCHES, Provider, TOKEN_INDEX, TOKEN_INDEX_ILLUSTRATIVE, monthLabel } from "./data";
import { Chip, XLink } from "./ui";

const PROVIDERS: Provider[] = ["Meta", "Mistral AI", "IBM", "DeepSeek", "Cerebras"];

// chart geometry (SVG user units; the svg scales to its container)
const VH = 280;
const PAD = { l: 44, r: 70, t: 24, b: 34 };
const MAX = 12;

export default function ModelLaunches() {
  const [provider, setProvider] = useState<Provider | "All">("All");
  const [hoverMonth, setHoverMonth] = useState<number | null>(null);
  const [focusModel, setFocusModel] = useState<string | null>(null);
  const [table, setTable] = useState(false);

  // The svg is drawn in real pixels (min 520) so labels keep their size on any screen.
  const plotRef = useRef<HTMLDivElement>(null);
  const [VW, setVW] = useState(760);
  useEffect(() => {
    const el = plotRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setVW(Math.max(520, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [table]);

  const n = TOKEN_INDEX.length;
  const x = (i: number) => PAD.l + (i / (n - 1)) * (VW - PAD.l - PAD.r);
  const y = (v: number) => PAD.t + (1 - v / MAX) * (VH - PAD.t - PAD.b);
  const monthIdx = (m: string) => TOKEN_INDEX.findIndex((p) => p.month === m);

  const visible = MODEL_LAUNCHES.filter((m) => provider === "All" || m.provider === provider);
  const line = TOKEN_INDEX.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
  const area = `${line} L${x(n - 1)},${y(0)} L${x(0)},${y(0)} Z`;

  // stack markers that share a month
  const markers = useMemo(() => {
    const seen: Record<string, number> = {};
    return MODEL_LAUNCHES.map((m) => {
      const k = seen[m.month] ?? 0;
      seen[m.month] = k + 1;
      return { ...m, i: monthIdx(m.month), stack: k };
    });
  }, []);

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * VW;
    const i = Math.round(((px - PAD.l) / (VW - PAD.l - PAD.r)) * (n - 1));
    setHoverMonth(i >= 0 && i < n ? i : null);
  };

  const hovered = hoverMonth !== null ? TOKEN_INDEX[hoverMonth] : null;
  const hoveredLaunches = hovered ? MODEL_LAUNCHES.filter((m) => m.month === hovered.month) : [];
  const tipLeft = hoverMonth !== null ? x(hoverMonth) : 0;

  return (
    <div className="xp-stack">
      <div className="xp-chart-card">
        <div className="xp-chart-head">
          <div>
            <div className="xp-chart-title">Token usage on the inference API</div>
            <div className="xp-chart-sub">Indexed to May 2024 = 1×, with model launches marked</div>
          </div>
          <div className="xp-hero">
            <span className="xp-hero-num">+1,100%</span>
            <span className="xp-hero-label">May 2024 → Sep 2025</span>
          </div>
        </div>

        {table ? (
          <div className="xp-table-wrap">
            <table className="xp-table">
              <thead>
                <tr>
                  <th>Month</th>
                  <th>Token index</th>
                  <th>Launches</th>
                </tr>
              </thead>
              <tbody>
                {TOKEN_INDEX.map((p) => (
                  <tr key={p.month}>
                    <td>{monthLabel(p.month)}</td>
                    <td>{p.value.toFixed(1)}×</td>
                    <td>{MODEL_LAUNCHES.filter((m) => m.month === p.month).map((m) => m.family).join(", ") || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="xp-chart-plot" ref={plotRef}>
            <svg
              viewBox={`0 0 ${VW} ${VH}`}
              width={VW}
              height={VH}
              role="img"
              aria-label="Token usage grew from 1x in May 2024 to 12x in September 2025, with model launches marked along the way"
              onPointerMove={onMove}
              onPointerLeave={() => setHoverMonth(null)}
            >
              <defs>
                <linearGradient id="tokFill" x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0" stopColor="#e8c77a" stopOpacity="0.32" />
                  <stop offset="1" stopColor="#e8c77a" stopOpacity="0.02" />
                </linearGradient>
              </defs>
              {[0, 3, 6, 9, 12].map((v) => (
                <g key={v}>
                  <line x1={PAD.l} x2={VW - PAD.r} y1={y(v)} y2={y(v)} className="xp-grid" />
                  <text x={PAD.l - 8} y={y(v) + 4} textAnchor="end" className="xp-axis">
                    {v}×
                  </text>
                </g>
              ))}
              {TOKEN_INDEX.map((p, i) =>
                i % 4 === 0 || i === n - 1 ? (
                  <text key={p.month} x={x(i)} y={VH - 10} textAnchor="middle" className="xp-axis">
                    {monthLabel(p.month)}
                  </text>
                ) : null,
              )}
              <path d={area} fill="url(#tokFill)" />
              <path d={line} fill="none" stroke="#e8c77a" strokeWidth={2} strokeLinejoin="round" />
              {markers.map((m) => {
                const on = provider === "All" || m.provider === provider;
                const lit = focusModel === m.family || (hovered && hovered.month === m.month);
                const cy = y(TOKEN_INDEX[m.i].value) - 14 - m.stack * 14;
                return (
                  <g key={m.family} opacity={on ? 1 : 0.18}>
                    <line x1={x(m.i)} x2={x(m.i)} y1={cy} y2={y(TOKEN_INDEX[m.i].value)} className="xp-stem" />
                    <circle cx={x(m.i)} cy={cy} r={lit ? 6 : 4.5} className={`xp-marker ${lit ? "is-lit" : ""}`} />
                  </g>
                );
              })}
              {hoverMonth !== null && (
                <g>
                  <line x1={x(hoverMonth)} x2={x(hoverMonth)} y1={PAD.t} y2={y(0)} className="xp-crosshair" />
                  <circle cx={x(hoverMonth)} cy={y(TOKEN_INDEX[hoverMonth].value)} r={5} fill="#e8c77a" stroke="#0d2019" strokeWidth={2} />
                </g>
              )}
              <text x={x(0) + 6} y={y(1) - 8} className="xp-endlabel">1×</text>
              <text x={x(n - 1) + 8} y={y(12) + 4} className="xp-endlabel">12×</text>
            </svg>
            {hovered && (
              <div className="xp-tooltip" style={{ left: Math.min(Math.max(tipLeft, 90), VW - 130) }}>
                <div className="xp-tooltip-title">{monthLabel(hovered.month)}</div>
                <div>
                  {hovered.value.toFixed(1)}× May 2024{TOKEN_INDEX_ILLUSTRATIVE && hoverMonth !== 0 && hoverMonth !== n - 1 ? " (illustrative)" : ""}
                </div>
                {hoveredLaunches.map((m) => (
                  <div key={m.family} className="xp-tooltip-launch">
                    ◆ {m.family} <span>· {m.provider}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        <div className="xp-chart-foot">
          <span>
            {TOKEN_INDEX_ILLUSTRATIVE
              ? "Endpoints are actual (+1,100%). The curve between them is illustrative. ◆ marks a launch."
              : "◆ marks a launch."}
          </span>
          <button type="button" className="xp-textbtn" onClick={(e) => { e.stopPropagation(); setTable((t) => !t); }}>
            {table ? "Show chart" : "View as table"}
          </button>
        </div>
      </div>

      <div className="xp-filter-row" role="group" aria-label="Filter models by provider">
        <Chip active={provider === "All"} onClick={() => setProvider("All")}>All providers</Chip>
        {PROVIDERS.map((p) => (
          <Chip key={p} active={provider === p} onClick={() => setProvider(p)}>
            {p}
          </Chip>
        ))}
      </div>

      <div className="xp-catalog">
        {visible.map((m) => (
          <div
            key={m.family}
            className={`xp-model ${focusModel === m.family ? "is-focus" : ""}`}
            onPointerEnter={() => setFocusModel(m.family)}
            onPointerLeave={() => setFocusModel(null)}
            tabIndex={0}
            onFocus={() => setFocusModel(m.family)}
            onBlur={() => setFocusModel(null)}
          >
            <div className="xp-model-top">
              <span className="xp-provider">{m.provider}</span>
              <span className="xp-model-date">{monthLabel(m.month)}</span>
            </div>
            <div className="xp-model-name">{m.family}</div>
            <div className="xp-model-desc">{m.highlights}</div>
            <div className="xp-tags">
              {m.tags.map((t) => (
                <span key={t} className="xp-tag">{t}</span>
              ))}
              {m.source && <XLink href={m.source} className="xp-source">source ↗</XLink>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
