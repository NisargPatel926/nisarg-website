"use client";

import React, { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "./ui";

// Layout (SVG user units)
const VW = 760;
const VH = 300;
const CLIENT_X = 92;
const GW = { x: 300, y: 34, w: 170, h: 232 };
const PROV_X = 640;

const CLIENTS = [
  { id: "support", name: "Support agent", y: 70, home: 1 },
  { id: "claims", name: "Claims app", y: 150, home: 0 },
  { id: "dev", name: "Dev sandbox", y: 230, home: 2 },
];
// Providers the watsonx.ai model gateway publicly lists (plus watsonx-hosted models).
const PROVIDERS = [
  { name: "watsonx.ai", sub: "Granite · Llama · Mistral", y: 46, internal: true },
  { name: "OpenAI", sub: "", y: 98, internal: false },
  { name: "Anthropic", sub: "", y: 150, internal: false },
  { name: "NVIDIA NIM", sub: "", y: 202, internal: false },
  { name: "Cerebras", sub: "", y: 254, internal: false },
];

type Outcome = "ok" | "429" | "403" | "503";
interface Packet {
  id: number;
  client: number;
  provider: number;
  outcome: Outcome;
  t: number; // 0..2 (0-1 to gateway, 1-2 onward or back)
}

const RATE_LIMIT = 4; // claims app: requests per window
const WINDOW_MS = 6000;

export default function GatewayDemo() {
  const reduced = useReducedMotion();
  const [lb, setLb] = useState(true);
  const [rate, setRate] = useState(true);
  const [access, setAccess] = useState(true);
  const [outage, setOutage] = useState(false);
  const [running, setRunning] = useState(true);
  const [packets, setPackets] = useState<Packet[]>([]);
  const [stats, setStats] = useState({ ok: 0, "429": 0, "403": 0, "503": 0 } as Record<Outcome, number>);
  const rootRef = useRef<HTMLDivElement>(null);
  const visibleRef = useRef(true);
  const state = useRef({ id: 0, rr: 0, claimsTimes: [] as number[], lastSpawn: 0 });
  const policy = useRef({ lb, rate, access, outage });
  policy.current = { lb, rate, access, outage };

  useEffect(() => {
    if (reduced) setRunning(false);
  }, [reduced]);

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => (visibleRef.current = e.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const route = (client: number, now: number): { provider: number; outcome: Outcome } => {
    const p = policy.current;
    const s = state.current;
    const c = CLIENTS[client];
    // rate limiting: the claims app bursts past its quota
    if (p.rate && c.id === "claims") {
      s.claimsTimes = s.claimsTimes.filter((t) => now - t < WINDOW_MS);
      if (s.claimsTimes.length >= RATE_LIMIT) return { provider: -1, outcome: "429" };
      s.claimsTimes.push(now);
    }
    const down = p.outage ? 1 : -1; // OpenAI goes down
    let target = c.home;
    if (p.lb) {
      // spread across healthy providers this client is allowed to use
      const allowed = PROVIDERS.map((_, i) => i).filter(
        (i) => i !== down && !(p.access && c.id === "dev" && !PROVIDERS[i].internal),
      );
      target = allowed[s.rr++ % allowed.length];
    }
    if (p.access && c.id === "dev" && !PROVIDERS[target].internal) return { provider: target, outcome: "403" };
    if (target === down) return { provider: target, outcome: "503" };
    return { provider: target, outcome: "ok" };
  };

  const spawn = (now: number) => {
    const s = state.current;
    // the claims app sends bursts so rate limiting has something to do
    const client = Math.random() < 0.45 ? 1 : Math.random() < 0.5 ? 0 : 2;
    const r = route(client, now);
    const pk: Packet = { id: s.id++, client, provider: r.provider, outcome: r.outcome, t: 0 };
    setStats((st) => ({ ...st, [r.outcome]: st[r.outcome] + 1 }));
    return pk;
  };

  useEffect(() => {
    if (!running) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (visibleRef.current) {
        setPackets((ps) => {
          let next = ps.map((p) => ({ ...p, t: p.t + dt * 1.1 })).filter((p) => p.t < 2);
          if (now - state.current.lastSpawn > 420) {
            state.current.lastSpawn = now;
            next = [...next, spawn(now)];
          }
          return next;
        });
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running]);

  const step = () => {
    const now = performance.now();
    const pk = spawn(now);
    setPackets([{ ...pk, t: 1.6 }]);
  };

  const pos = (p: Packet) => {
    const c = CLIENTS[p.client];
    const gx = GW.x + GW.w / 2;
    const gy = GW.y + GW.h / 2;
    if (p.t < 1) {
      const u = p.t;
      return { x: CLIENT_X + 60 + (GW.x - CLIENT_X - 60) * u, y: c.y + (gy - c.y) * u * 0.35 };
    }
    const u = p.t - 1;
    if (p.outcome === "429" || p.outcome === "403") {
      // bounced back by the gateway
      return { x: GW.x - 4 - u * 120, y: c.y + (gy - c.y) * 0.35 * (1 - u) };
    }
    const pr = PROVIDERS[p.provider];
    const fromX = GW.x + GW.w;
    const fromY = gy + (pr.y - gy) * 0.2;
    const end = p.outcome === "503" ? 0.82 : 1;
    const uu = Math.min(u, end);
    void gx;
    return { x: fromX + (PROV_X - 70 - fromX) * uu, y: fromY + (pr.y - fromY) * uu };
  };

  const color: Record<Outcome, string> = { ok: "#e8c77a", "429": "#f18a59", "403": "#f18a59", "503": "#dc3c3d" };

  return (
    <div className="xp-stack" ref={rootRef}>
      <div className="xp-gw-controls" role="group" aria-label="Gateway policies">
        <Toggle on={lb} set={setLb} label="Load balancing" />
        <Toggle on={rate} set={setRate} label="Rate limits" />
        <Toggle on={access} set={setAccess} label="Access controls" />
        <span className="xp-gw-sep" />
        <Toggle on={outage} set={setOutage} label="Simulate OpenAI outage" warn />
        <button type="button" className="xp-textbtn" onClick={(e) => { e.stopPropagation(); setRunning((r) => !r); }}>
          {running ? "Pause" : "Play"}
        </button>
        {!running && (
          <button type="button" className="xp-textbtn" onClick={(e) => { e.stopPropagation(); step(); }}>
            Send one request
          </button>
        )}
      </div>

      <div className="xp-gw-stage">
        <svg viewBox={`0 0 ${VW} ${VH}`} role="img" aria-label="Requests from three apps pass through the AI gateway, which applies load balancing, rate limits and access controls before routing to model providers">
          {/* links */}
          {CLIENTS.map((c) => (
            <line key={c.id} x1={CLIENT_X + 60} y1={c.y} x2={GW.x} y2={GW.y + GW.h / 2 + (c.y - (GW.y + GW.h / 2)) * 0.35} className="xp-gw-link" />
          ))}
          {PROVIDERS.map((p, i) => (
            <line
              key={p.name}
              x1={GW.x + GW.w}
              y1={GW.y + GW.h / 2 + (p.y - (GW.y + GW.h / 2)) * 0.2}
              x2={PROV_X - 70}
              y2={p.y}
              className={`xp-gw-link ${outage && i === 1 ? "is-down" : ""}`}
            />
          ))}
          {/* clients */}
          {CLIENTS.map((c) => (
            <g key={c.id}>
              <rect x={CLIENT_X - 62} y={c.y - 17} width={122} height={34} rx={8} className="xp-gw-node" />
              <text x={CLIENT_X} y={c.y + 4} textAnchor="middle" className="xp-gw-text">{c.name}</text>
            </g>
          ))}
          {/* gateway */}
          <rect x={GW.x} y={GW.y} width={GW.w} height={GW.h} rx={14} className="xp-gw-box" />
          <text x={GW.x + GW.w / 2} y={GW.y + 30} textAnchor="middle" className="xp-gw-title">AI Gateway</text>
          {[
            ["Load balancing", lb],
            ["Rate limits", rate],
            ["Access controls", access],
          ].map(([label, on], i) => (
            <g key={label as string}>
              <rect x={GW.x + 16} y={GW.y + 56 + i * 52} width={GW.w - 32} height={38} rx={8} className={`xp-gw-policy ${on ? "is-on" : ""}`} />
              <text x={GW.x + GW.w / 2} y={GW.y + 80 + i * 52} textAnchor="middle" className="xp-gw-text">
                {label as string}{on ? "" : " · off"}
              </text>
            </g>
          ))}
          {/* providers */}
          {PROVIDERS.map((p, i) => {
            const down = outage && i === 1;
            return (
              <g key={p.name}>
                <rect x={PROV_X - 70} y={p.y - 19} width={170} height={38} rx={8} className={`xp-gw-node ${down ? "is-down" : ""}`} />
                <text x={PROV_X + 15} y={p.sub ? p.y - 2 : p.y + 4} textAnchor="middle" className="xp-gw-text">
                  {p.name}{down ? " · down" : ""}
                </text>
                {p.sub && (
                  <text x={PROV_X + 15} y={p.y + 12} textAnchor="middle" className="xp-gw-sub">{p.sub}</text>
                )}
              </g>
            );
          })}
          {/* requests */}
          {packets.map((p) => {
            const { x, y } = pos(p);
            const bounced = p.t >= 1 && p.outcome !== "ok";
            return (
              <g key={p.id}>
                <circle cx={x} cy={y} r={5} fill={p.t < 1 ? "#e9efe3" : color[p.outcome]} />
                {bounced && (
                  <text x={x} y={y - 9} textAnchor="middle" className="xp-gw-code" fill={color[p.outcome]}>
                    {p.outcome}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      <div className="xp-gw-stats">
        <Stat n={stats.ok} label="Routed" tone="ok" />
        <Stat n={stats["429"]} label="429 · Rate limited" tone="warn" />
        <Stat n={stats["403"]} label="403 · Access denied" tone="warn" />
        <Stat n={stats["503"]} label="503 · Provider down" tone="bad" />
      </div>
      <p className="xp-note">
        A simulation of the gateway&apos;s policies, not live traffic. Try turning off load balancing during an outage: requests
        that can&apos;t fail over get a 503. Turning off access controls lets the dev sandbox reach external providers.
      </p>
    </div>
  );
}

function Toggle({ on, set, label, warn }: { on: boolean; set: (v: boolean) => void; label: string; warn?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      className={`xp-toggle ${on ? "is-on" : ""} ${warn ? "is-warn" : ""}`}
      onClick={(e) => {
        e.stopPropagation();
        set(!on);
      }}
    >
      <span className="xp-toggle-track" aria-hidden="true">
        <span className="xp-toggle-thumb" />
      </span>
      {label}
    </button>
  );
}

function Stat({ n, label, tone }: { n: number; label: string; tone: "ok" | "warn" | "bad" }) {
  const icon = tone === "ok" ? "✓" : tone === "warn" ? "!" : "✕";
  return (
    <div className={`xp-gw-stat is-${tone}`}>
      <span className="xp-gw-stat-icon" aria-hidden="true">{icon}</span>
      <span className="xp-gw-stat-n">{n}</span>
      <span className="xp-gw-stat-label">{label}</span>
    </div>
  );
}
