"use client";

import React, { useMemo, useState } from "react";
import { XLink } from "./ui";

/*
 * An interactive recreation of the agent monitoring experience in
 * watsonx Orchestrate. All numbers are sample data from IBM's public demo
 * environment; nothing here is live.
 */

const IBM_DEMO = "https://www.ibm.com/products/watsonx-orchestrate/interactive-demo";

interface Agent {
  name: string;
  conversations: number;
  up: number;
  down: number;
}

const AGENTS: Agent[] = [
  { name: "AskTalent", conversations: 120, up: 35, down: 2 },
  { name: "AskProcurement", conversations: 93, up: 16, down: 3 },
  { name: "AskHR", conversations: 87, up: 42, down: 2 },
  { name: "AskMarketing", conversations: 72, up: 25, down: 1 },
  { name: "AskLegal", conversations: 71, up: 16, down: 3 },
  { name: "AskGovernance", conversations: 60, up: 25, down: 3 },
  { name: "AskIT", conversations: 53, up: 15, down: 3 },
  { name: "AskFinance", conversations: 46, up: 21, down: 3 },
  { name: "AskIBM", conversations: 43, up: 18, down: 2 },
  { name: "AskSales", conversations: 27, up: 18, down: 1 },
];

interface Tool {
  name: string;
  calls: number;
  latency: number;
  failures: number;
}

const TOOL_POOL = [
  "travel_policy_check",
  "procurement_status_lookup",
  "expense_report_review",
  "workspace_request_status",
  "support_escalation_lookup",
  "candidate_profile_search",
  "contract_clause_lookup",
  "policy_document_search",
  "ticket_status_lookup",
  "budget_variance_report",
];

// Small deterministic generator so every agent has stable sample details.
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Detail {
  conversations: number;
  users: number;
  inTok: string;
  outTok: string;
  duration: string;
  latency: number;
  messages: number;
  hourly: { ok: number; failed: number }[];
  helpfulness: number;
  hallucination: number;
  toxicity: number;
  tools: Tool[];
}

const HOURS = ["12 AM", "2 AM", "4 AM", "6 AM", "8 AM", "10 AM", "12 PM", "2 PM", "4 PM", "6 PM", "8 PM"];

function detailFor(agent: Agent, index: number): Detail {
  if (agent.name === "AskIBM") {
    // Numbers as shown in the demo environment.
    return {
      conversations: 43,
      users: 23,
      inTok: "83k",
      outTok: "46k",
      duration: "3m 46s",
      latency: 844,
      messages: 186,
      hourly: [2, 1, 1, 3, 14, 27, 31, 36, 34, 22, 15].map((n, i) => ({ ok: n - (i === 5 || i === 7 ? 1 : 0), failed: i === 5 || i === 7 ? 1 : 0 })),
      helpfulness: 93.5,
      hallucination: 3.4,
      toxicity: 1.1,
      tools: [
        { name: "travel_policy_check", calls: 30, latency: 549, failures: 1 },
        { name: "procurement_status_lookup", calls: 12, latency: 692, failures: 1 },
        { name: "expense_report_review", calls: 11, latency: 836, failures: 0 },
        { name: "workspace_request_status", calls: 9, latency: 633, failures: 0 },
        { name: "support_escalation_lookup", calls: 3, latency: 776, failures: 0 },
      ],
    };
  }
  const r = seeded(index * 7919 + agent.conversations);
  const c = agent.conversations;
  const messages = Math.round(c * (3.6 + r() * 1.6));
  const shape = [0.01, 0.01, 0.01, 0.02, 0.07, 0.14, 0.17, 0.19, 0.18, 0.12, 0.08];
  let failedLeft = Math.max(1, Math.round(messages * 0.012));
  const hourly = shape.map((f) => {
    const n = Math.max(0, Math.round(messages * f * (0.85 + r() * 0.3)));
    const failed = failedLeft > 0 && n > 10 && r() < 0.4 ? 1 : 0;
    failedLeft -= failed;
    return { ok: n - failed, failed };
  });
  const tools = Array.from({ length: 4 }, (_, i) => {
    const calls = Math.max(2, Math.round((c * 0.7) / (i + 1.2) + r() * 4));
    return {
      name: TOOL_POOL[(index * 3 + i * 2) % TOOL_POOL.length],
      calls,
      latency: Math.round(480 + r() * 420),
      failures: r() < 0.35 ? 1 : 0,
    };
  });
  const sec = Math.round(140 + r() * 120);
  return {
    conversations: c,
    users: Math.round(c * (0.45 + r() * 0.15)),
    inTok: `${Math.round(c * (1.6 + r() * 0.6))}k`,
    outTok: `${Math.round(c * (0.9 + r() * 0.4))}k`,
    duration: `${Math.floor(sec / 60)}m ${String(sec % 60).padStart(2, "0")}s`,
    latency: Math.round(700 + r() * 300),
    messages,
    hourly,
    helpfulness: Math.round((89 + r() * 7) * 10) / 10,
    hallucination: Math.round((2 + r() * 3) * 10) / 10,
    toxicity: Math.round((0.4 + r() * 1.2) * 10) / 10,
    tools,
  };
}

interface Turn {
  role: "user" | "agent" | "tool";
  text: string;
  redacted?: number;
  json?: Record<string, string | number>;
}
interface Session {
  id: string;
  ago: string;
  user: string;
  started: string;
  cost: string;
  quality: { toxicity: number; inPii: number; outPii: number };
  feedback: "up" | "down";
  turns: Turn[];
}

function sessionsFor(agent: Agent, tools: Tool[]): Session[] {
  const t = (i: number) => tools[i % tools.length].name;
  return [
    {
      id: "session-4a82508a-b9c7",
      ago: "14m ago",
      user: "demo.user@example.com",
      started: "Dec 16, 8:48 PM",
      cost: "$0.0038",
      quality: { toxicity: 0.01, inPii: 0.84, outPii: 0.03 },
      feedback: "up",
      turns: [
        { role: "user", text: "Can I book this client travel itinerary within policy? User identifier: [REDACTED].", redacted: 2 },
        { role: "agent", text: `I will call ${t(0)} with this thread context before I answer.` },
        { role: "tool", text: t(0), json: { status: "ok", source: "ibm_runtime", records_returned: 2, latency_ms: 420 } },
        { role: "agent", text: "The travel policy allows the route, but the hotel rate needs an exception because it exceeds the city cap." },
      ],
    },
    {
      id: "session-91c03e7d-22af",
      ago: "2h ago",
      user: "demo.user2@example.com",
      started: "Dec 16, 6:31 PM",
      cost: "$0.0029",
      quality: { toxicity: 0.0, inPii: 0.12, outPii: 0.01 },
      feedback: "up",
      turns: [
        { role: "user", text: "Where is purchase order PO-20418 in the approval chain?" },
        { role: "agent", text: `Let me look that up with ${t(1)}.` },
        { role: "tool", text: t(1), json: { status: "ok", source: "ibm_runtime", records_returned: 1, latency_ms: 610 } },
        { role: "agent", text: "PO-20418 is waiting on the second-level approver. It has been in that state for 2 business days." },
      ],
    },
    {
      id: "session-c7e1f940-5b3d",
      ago: "15h ago",
      user: "demo.user3@example.com",
      started: "Dec 16, 5:12 AM",
      cost: "$0.0051",
      quality: { toxicity: 0.02, inPii: 0.31, outPii: 0.02 },
      feedback: "down",
      turns: [
        { role: "user", text: "Review my expense report from last week and flag anything out of policy." },
        { role: "agent", text: `Calling ${t(2)} for the latest report.` },
        { role: "tool", text: t(2), json: { status: "error", source: "ibm_runtime", error: "upstream_timeout", latency_ms: 3000 } },
        { role: "agent", text: "I couldn't reach the expense system just now. Please try again in a few minutes." },
      ],
    },
  ].map((s) => ({ ...s, id: `${s.id}·${agent.name.slice(3, 6).toLowerCase()}` })) as Session[];
}

type View = { page: "overview" } | { page: "agent"; agent: number; tab: "overview" | "conversations" };

export default function OrchestrateDemo() {
  const [view, setView] = useState<View>({ page: "overview" });
  const stop = (fn: () => void) => (e: React.MouseEvent) => {
    e.stopPropagation();
    fn();
  };

  return (
    <div className="xp-stack">
      <div className="xp-app">
        <div className="xp-app-bar">
          <span className="xp-app-dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <nav className="xp-crumbs" aria-label="Demo navigation">
            <button type="button" onClick={stop(() => setView({ page: "overview" }))} className={view.page === "overview" ? "is-current" : ""}>
              Agent analytics
            </button>
            {view.page === "agent" && (
              <>
                <span aria-hidden="true">/</span>
                <span className="is-current">{AGENTS[view.agent].name}</span>
              </>
            )}
          </nav>
          <span className="xp-app-badge">Sample data</span>
        </div>
        <div className="xp-app-body">
          {view.page === "overview" ? (
            <Overview onOpen={(i) => setView({ page: "agent", agent: i, tab: "overview" })} />
          ) : (
            <AgentView
              index={view.agent}
              tab={view.tab}
              setTab={(tab) => setView({ ...view, tab })}
            />
          )}
        </div>
      </div>
      <p className="xp-note">
        Recreated with sample data from IBM&apos;s demo environment. Click an agent to drill into its quality metrics, tools and
        conversation traces. <XLink href={IBM_DEMO}>Try IBM&apos;s interactive demo ↗</XLink>
      </p>
    </div>
  );
}

function Overview({ onOpen }: { onOpen: (i: number) => void }) {
  const max = AGENTS[0].conversations;
  return (
    <div className="xp-stack">
      <div className="xp-kpis">
        <Kpi value="672" label="Total conversations" />
        <Kpi value="357" label="Unique users" />
        <Kpi value="3m 02s" label="Avg. duration" />
      </div>
      <div className="xp-two">
        <section className="xp-panel">
          <h4 className="xp-panel-title">Conversations by agent · top 10</h4>
          <ul className="xp-bars">
            {AGENTS.map((a, i) => (
              <li key={a.name}>
                <button
                  type="button"
                  className="xp-bar-row"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpen(i);
                  }}
                  aria-label={`${a.name}: ${a.conversations} conversations. Open details`}
                >
                  <span className="xp-bar-name">{a.name}</span>
                  <span className="xp-bar-track">
                    <span className="xp-bar-fill" style={{ width: `${(a.conversations / max) * 100}%` }} />
                  </span>
                  <span className="xp-bar-val">{a.conversations}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
        <section className="xp-panel">
          <h4 className="xp-panel-title">User feedback</h4>
          <table className="xp-table xp-table-tight">
            <thead>
              <tr>
                <th scope="col">Agent</th>
                <th scope="col" className="num">👍</th>
                <th scope="col" className="num">👎</th>
                <th scope="col" className="num">Positive</th>
              </tr>
            </thead>
            <tbody>
              {AGENTS.map((a, i) => (
                <tr key={a.name}>
                  <td>
                    <button type="button" className="xp-linkbtn" onClick={(e) => { e.stopPropagation(); onOpen(i); }}>
                      {a.name}
                    </button>
                  </td>
                  <td className="num">{a.up}</td>
                  <td className="num">{a.down}</td>
                  <td className="num">{Math.round((a.up / (a.up + a.down)) * 100)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </div>
  );
}

function Kpi({ value, label }: { value: string; label: string }) {
  return (
    <div className="xp-kpi">
      <div className="xp-kpi-value">{value}</div>
      <div className="xp-kpi-label">{label}</div>
    </div>
  );
}

function AgentView({ index, tab, setTab }: { index: number; tab: "overview" | "conversations"; setTab: (t: "overview" | "conversations") => void }) {
  const agent = AGENTS[index];
  const d = useMemo(() => detailFor(agent, index), [agent, index]);
  return (
    <div className="xp-stack">
      <div className="xp-tabs" role="tablist">
        {(["overview", "conversations"] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            className={`xp-tab ${tab === t ? "is-active" : ""}`}
            onClick={(e) => {
              e.stopPropagation();
              setTab(t);
            }}
          >
            {t === "overview" ? "Overview" : "Conversations"}
          </button>
        ))}
      </div>
      {tab === "overview" ? <AgentOverview agent={agent} d={d} /> : <Conversations agent={agent} d={d} />}
    </div>
  );
}

function AgentOverview({ agent, d }: { agent: Agent; d: Detail }) {
  const rated = agent.up + agent.down;
  const pos = Math.round((agent.up / rated) * 100);
  return (
    <div className="xp-stack">
      <div className="xp-kpis xp-kpis-6">
        <Kpi value={String(d.conversations)} label="Conversations" />
        <Kpi value={String(d.users)} label="Users" />
        <Kpi value={d.inTok} label="Input tokens" />
        <Kpi value={d.outTok} label="Output tokens" />
        <Kpi value={d.duration} label="Avg. duration" />
        <Kpi value={`${d.latency}ms`} label="Avg. latency" />
      </div>
      <div className="xp-two">
        <section className="xp-panel">
          <h4 className="xp-panel-title">
            Usage trend <span className="xp-dim">· {d.messages} messages</span>
          </h4>
          <UsageChart hourly={d.hourly} />
        </section>
        <section className="xp-panel">
          <h4 className="xp-panel-title">User feedback</h4>
          <div className="xp-feedback">
            <div className="xp-feedback-num">{pos}%</div>
            <div className="xp-dim">positive · {rated} rated messages</div>
            <div className="xp-meter" aria-hidden="true">
              <span className="xp-meter-up" style={{ width: `${pos}%` }} />
            </div>
            <div className="xp-feedback-legend">
              <span>👍 {agent.up}</span>
              <span>👎 {agent.down}</span>
            </div>
          </div>
          <h4 className="xp-panel-title xp-mt">Evaluation quality · LLM-as-a-Judge</h4>
          <Quality label="Helpfulness" value={d.helpfulness} good="high" />
          <Quality label="Hallucination" value={d.hallucination} good="low" />
          <Quality label="Toxicity" value={d.toxicity} good="low" />
        </section>
      </div>
      <section className="xp-panel">
        <h4 className="xp-panel-title">Tools</h4>
        <div className="xp-table-wrap">
          <table className="xp-table">
            <thead>
              <tr>
                <th scope="col">Tool</th>
                <th scope="col" className="num">Calls</th>
                <th scope="col" className="num">Avg. latency</th>
                <th scope="col" className="num">Failures</th>
                <th scope="col" className="num">Failure rate</th>
                <th scope="col">Health</th>
              </tr>
            </thead>
            <tbody>
              {d.tools.map((t) => {
                const rate = (t.failures / t.calls) * 100;
                const ok = rate === 0;
                return (
                  <tr key={t.name}>
                    <td className="mono">{t.name}</td>
                    <td className="num">{t.calls}</td>
                    <td className="num">{t.latency}ms</td>
                    <td className="num">{t.failures}</td>
                    <td className="num">{rate.toFixed(1)}%</td>
                    <td>
                      <span className={`xp-status ${ok ? "is-good" : "is-warn"}`}>
                        <span aria-hidden="true">{ok ? "✓" : "!"}</span> {ok ? "Healthy" : "Needs attention"}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function Quality({ label, value, good }: { label: string; value: number; good: "high" | "low" }) {
  const ok = good === "high" ? value >= 85 : value <= 5;
  return (
    <div className="xp-quality">
      <span className="xp-quality-label">{label}</span>
      <span className="xp-quality-track" aria-hidden="true">
        <span className="xp-quality-fill" style={{ width: `${value}%` }} />
      </span>
      <span className="xp-quality-val">{value}%</span>
      <span className={`xp-status ${ok ? "is-good" : "is-warn"}`} title={good === "high" ? "Higher is better" : "Lower is better"}>
        <span aria-hidden="true">{ok ? "✓" : "!"}</span>
        <span className="sr-only">{ok ? "Within target" : "Outside target"}</span>
      </span>
    </div>
  );
}

function UsageChart({ hourly }: { hourly: { ok: number; failed: number }[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 480;
  const H = 180;
  const P = { l: 28, r: 6, t: 10, b: 22 };
  const max = Math.max(...hourly.map((h) => h.ok + h.failed), 1);
  const top = Math.ceil(max / 10) * 10;
  const bw = (W - P.l - P.r) / hourly.length;
  const y = (v: number) => P.t + (H - P.t - P.b) * (1 - v / top);
  const h = hover !== null ? hourly[hover] : null;
  return (
    <div className="xp-usage">
      <div className="xp-legend">
        <span><i className="xp-swatch is-ok" /> Successful</span>
        <span><i className="xp-swatch is-fail" /> Failed</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Messages per two-hour window, split into successful and failed" onMouseLeave={() => setHover(null)}>
        {[0, top / 2, top].map((v) => (
          <g key={v}>
            <line x1={P.l} x2={W - P.r} y1={y(v)} y2={y(v)} className="xp-grid" />
            <text x={P.l - 6} y={y(v) + 3} textAnchor="end" className="xp-axis">{v}</text>
          </g>
        ))}
        {hourly.map((d, i) => {
          const x = P.l + i * bw + 3;
          const w = bw - 6;
          const okTop = y(d.ok);
          const failTop = y(d.ok + d.failed);
          return (
            <g key={i} onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} tabIndex={0} aria-label={`${HOURS[i]}: ${d.ok} successful, ${d.failed} failed`}>
              <rect x={P.l + i * bw} y={P.t} width={bw} height={H - P.t - P.b} fill="transparent" />
              {d.ok > 0 && <rect x={x} y={okTop} width={w} height={y(0) - okTop} rx={2} className={`xp-col ${hover === i ? "is-lit" : ""}`} />}
              {d.failed > 0 && <rect x={x} y={failTop} width={w} height={Math.max(2, okTop - failTop - 2)} rx={1} className="xp-col-fail" />}
              {i % 2 === 0 && (
                <text x={P.l + i * bw + bw / 2} y={H - 6} textAnchor="middle" className="xp-axis">
                  {HOURS[i]}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      {h && hover !== null && (
        <div className="xp-tooltip xp-tooltip-inline" style={{ left: `${((P.l + hover * bw + bw / 2) / W) * 100}%` }}>
          <div className="xp-tooltip-title">{HOURS[hover]}</div>
          <div>{h.ok} successful</div>
          <div>{h.failed} failed</div>
        </div>
      )}
    </div>
  );
}

function Conversations({ agent, d }: { agent: Agent; d: Detail }) {
  const sessions = useMemo(() => sessionsFor(agent, d.tools), [agent, d.tools]);
  const [sel, setSel] = useState(0);
  const [openTool, setOpenTool] = useState(true);
  const s = sessions[sel];
  return (
    <div className="xp-convo">
      <ul className="xp-sessions" aria-label="Sessions">
        {sessions.map((x, i) => (
          <li key={x.id}>
            <button
              type="button"
              className={`xp-session ${i === sel ? "is-active" : ""}`}
              onClick={(e) => {
                e.stopPropagation();
                setSel(i);
                setOpenTool(true);
              }}
            >
              <span className="mono">{x.id.split("·")[0]}</span>
              <span className="xp-dim">{x.ago}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="xp-transcript">
        {s.turns.map((t, i) =>
          t.role === "tool" ? (
            <div key={i} className="xp-turn is-tool">
              <button
                type="button"
                className="xp-toolcall"
                aria-expanded={openTool}
                onClick={(e) => {
                  e.stopPropagation();
                  setOpenTool((o) => !o);
                }}
              >
                <span aria-hidden="true">{openTool ? "▾" : "▸"}</span> Tool call · <span className="mono">{t.text}</span>
                <span className={`xp-status ${t.json?.status === "ok" ? "is-good" : "is-bad"}`}>
                  <span aria-hidden="true">{t.json?.status === "ok" ? "✓" : "✕"}</span> {t.json?.status === "ok" ? "ok" : "error"}
                </span>
              </button>
              {openTool && <pre className="xp-json">{JSON.stringify(t.json, null, 2)}</pre>}
            </div>
          ) : (
            <div key={i} className={`xp-turn is-${t.role}`}>
              <div className="xp-turn-who">{t.role === "user" ? "User" : agent.name}</div>
              <div className="xp-bubble">{t.text}</div>
              {t.redacted && (
                <div className="xp-pii">
                  <span aria-hidden="true">🛡</span> PII filter · {t.redacted} values redacted before model invocation
                </div>
              )}
            </div>
          ),
        )}
      </div>
      <aside className="xp-details" aria-label="Trace details">
        <h4 className="xp-panel-title">Details</h4>
        <dl>
          <dt>User</dt>
          <dd className="mono">{s.user}</dd>
          <dt>Started</dt>
          <dd>{s.started}</dd>
          <dt>Trace status</dt>
          <dd>
            {s.turns.some((t) => t.json?.status === "error") ? (
              <span className="xp-status is-warn">
                <span aria-hidden="true">!</span> Tool error
              </span>
            ) : (
              <span className="xp-status is-good">
                <span aria-hidden="true">✓</span> Successful
              </span>
            )}
          </dd>
          <dt>Feedback</dt>
          <dd>{s.feedback === "up" ? "👍 1 · 👎 0" : "👍 0 · 👎 1"}</dd>
          <dt>Controls applied</dt>
          <dd>{s.turns.some((t) => t.redacted) ? "PII filter · agent input · redacted" : "PII filter · agent input"}</dd>
          <dt>Quality</dt>
          <dd>
            Toxicity {s.quality.toxicity.toFixed(2)} · Input PII {s.quality.inPii.toFixed(2)} · Output PII {s.quality.outPii.toFixed(2)}
          </dd>
          <dt>Total cost</dt>
          <dd>{s.cost}</dd>
        </dl>
      </aside>
    </div>
  );
}
