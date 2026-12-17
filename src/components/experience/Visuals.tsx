"use client";

import React, { useState } from "react";
import { GOVERNANCE_SOURCES, IBM_BOB_PACKAGES, PRESS } from "./data";
import { Metric, XLink } from "./ui";

/* ---------- Observability & AI Governance ---------- */

const SOURCE_DETAIL: Record<string, string> = {
  "Azure AI Foundry": "Agents built and evaluated in Azure",
  "AWS Bedrock": "Agents running on Bedrock",
  Langfuse: "Open-source LLM tracing and evals",
  Arize: "Agent observability and evaluation",
};

export function GovernanceHub() {
  const [active, setActive] = useState<string | null>(null);
  return (
    <div className="xp-stack">
      <div className="xp-flow xp-flow-gov">
        <div className="xp-flow-col">
          <div className="xp-flow-label">Agent &amp; observability platforms</div>
          {GOVERNANCE_SOURCES.map((s) => (
            <button
              key={s}
              type="button"
              className={`xp-node ${active === s ? "is-active" : ""}`}
              onMouseEnter={() => setActive(s)}
              onFocus={() => setActive(s)}
              onMouseLeave={() => setActive(null)}
              onBlur={() => setActive(null)}
            >
              <span className="xp-node-name">{s}</span>
              <span className="xp-node-sub">{SOURCE_DETAIL[s]}</span>
            </button>
          ))}
        </div>
        <div className="xp-flow-arrow" aria-hidden="true">
          <span className={active ? "is-flowing" : ""}>agent metrics →</span>
        </div>
        <div className="xp-flow-col">
          <div className="xp-flow-label">Connectors</div>
          <div className="xp-node is-hub">
            <span className="xp-node-name">watsonx.governance</span>
            <span className="xp-node-sub">Metrics ingested as compliance evidence</span>
          </div>
        </div>
        <div className="xp-flow-arrow" aria-hidden="true">
          <span>evidence →</span>
        </div>
        <div className="xp-flow-col">
          <div className="xp-flow-label">Governance</div>
          <div className="xp-node">
            <span className="xp-node-name">Controls</span>
            <span className="xp-node-sub">Checked against live agent behavior</span>
          </div>
          <div className="xp-node">
            <span className="xp-node-name">Policies</span>
            <span className="xp-node-sub">Backed by evidence, not attestations</span>
          </div>
        </div>
      </div>
      <div className="xp-metrics">
        <Metric value="4" label="platform connectors shipped" />
        <Metric value="12" label="enterprise accounts adopted" />
        <Metric value="200+" label="agents governed" />
      </div>
    </div>
  );
}

/* ---------- Inference: custom runtimes ---------- */

export function CustomRuntimes() {
  return (
    <div className="xp-stack">
      <div className="xp-compare">
        <div className="xp-compare-col">
          <div className="xp-flow-label">Before</div>
          <ol className="xp-steps is-before">
            <li>A new open model is released</li>
            <li>The platform team builds and validates support</li>
            <li>It ships in the next on-prem release</li>
          </ol>
          <div className="xp-lag">
            <span className="xp-lag-bar" aria-hidden="true" />
            <span>~2 months before large on-prem accounts can use it</span>
          </div>
        </div>
        <div className="xp-compare-col is-after">
          <div className="xp-flow-label">After · bring your own runtime</div>
          <ol className="xp-steps">
            <li>Pick a certified vLLM build from the registry</li>
            <li>Deploy it as a custom runtime</li>
            <li>Serve your own model on hosted inference</li>
          </ol>
          <div className="xp-lag is-gone">
            <span className="xp-lag-bar" aria-hidden="true" />
            <span>No waiting on the platform release cycle</span>
          </div>
        </div>
      </div>
      <p className="xp-note">
        I defined the requirements and pricing for bring-your-own-model hosted inference, then launched custom runtimes with
        engineering.
      </p>
    </div>
  );
}

/* ---------- Inference: pricing & GTM ---------- */

export function PricingGTM() {
  const steps = [
    { k: "Benchmark", t: "Cost per token on GPUs", d: "Measured serving cost for each model in the portfolio." },
    { k: "Price", t: "Pricing for the LLM portfolio", d: "Set prices that hold margin against that cost." },
    { k: "Position", t: "Small-model messaging", d: "Explained when a smaller model beats a frontier one for enterprise buyers." },
    { k: "Enable", t: "Sales & marketing", d: "Adopted for enablement and demos." },
  ];
  return (
    <ol className="xp-pipeline">
      {steps.map((s, i) => (
        <li key={s.k} className="xp-pipe">
          <span className="xp-pipe-n">{i + 1}</span>
          <span className="xp-pipe-k">{s.k}</span>
          <span className="xp-pipe-t">{s.t}</span>
          <span className="xp-pipe-d">{s.d}</span>
        </li>
      ))}
    </ol>
  );
}

/* ---------- IBM Bob ---------- */

export function BobPackages() {
  return (
    <div className="xp-stack">
      <div className="xp-packages">
        {IBM_BOB_PACKAGES.map((p) => (
          <div key={p.name} className={`xp-package ${p.status === "Incubating" ? "is-lead" : ""}`}>
            <span className="xp-package-status">{p.status === "Incubating" ? "● Incubating" : "Premium package"}</span>
            <span className="xp-package-name">{p.name}</span>
            {p.note && <span className="xp-package-note">{p.note}</span>}
          </div>
        ))}
      </div>
      <div className="xp-partners">
        <span className="xp-flow-label">Working with</span>
        {["Engineering", "Marketing", "Sales"].map((x) => (
          <span key={x} className="xp-tag">{x}</span>
        ))}
        <span className="xp-flow-label">on</span>
        {["Positioning", "Pricing", "Launch benchmarks"].map((x) => (
          <span key={x} className="xp-tag">{x}</span>
        ))}
      </div>
    </div>
  );
}

/* ---------- Product Strategy ---------- */

export function StrategyOps() {
  const path = ["Associate", "Senior Associate", "Manager"];
  const wins = [
    { v: "+45%", l: "monthly active users", d: "Led the redesign of an internal NLP-driven analyst insights product." },
    { v: "$7M", l: "cross-sell surfaced", d: "Built a causal rule mining model across the Data & AI portfolio." },
    { v: "$5B", l: "business, portfolio strategy", d: "A performance framework the CFO adopted for budget allocation." },
    { v: "30", l: "products in that framework", d: "Budget allocation across IBM's Data & AI products." },
    { v: "3", l: "GTM & pricing pathways", d: "The Cloud Pak for Data business case behind the packaging leadership adopted." },
  ];
  return (
    <div className="xp-stack">
      <ol className="xp-promo" aria-label="Promotions, Jan 2020 to Dec 2022">
        {path.map((p, i) => (
          <li key={p} className={i === path.length - 1 ? "is-current" : ""}>
            <span className="xp-promo-dot" aria-hidden="true" />
            <span>{p}</span>
          </li>
        ))}
      </ol>
      <div className="xp-wins">
        {wins.map((w) => (
          <div key={w.l} className="xp-win">
            <div className="xp-metric-value">{w.v}</div>
            <div className="xp-metric-label">{w.l}</div>
            <div className="xp-win-d">{w.d}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------- WeaveGrid ---------- */

export function WeaveGrid() {
  const steps = [
    { k: "Discover", t: "15+ customer interviews" },
    { k: "Prioritize", t: "Opportunity framework" },
    { k: "Model", t: "Driver compliance scoring" },
    { k: "Ship", t: "Dashboard across 10+ utility programs" },
  ];
  return (
    <div className="xp-stack">
      <ol className="xp-pipeline is-compact">
        {steps.map((s, i) => (
          <li key={s.k} className="xp-pipe">
            <span className="xp-pipe-n">{i + 1}</span>
            <span className="xp-pipe-k">{s.k}</span>
            <span className="xp-pipe-t">{s.t}</span>
          </li>
        ))}
      </ol>
      <p className="xp-note">WeaveGrid is a Series B startup that helps utilities manage EV charging on the grid.</p>
    </div>
  );
}

/* ---------- SeaStraws ---------- */

export function SeaStraws() {
  return (
    <div className="xp-stack">
      <div className="xp-metrics">
        <Metric value="600+" label="clients nationwide" />
        <Metric value="$250K" label="pre-seed · Quake Capital" />
        <Metric value="$50K" label="Grand Prize · NYU Entrepreneurs Challenge" />
        <Metric value="243" label="teams in the challenge" />
      </div>
      <div className="xp-flow-label">In the press</div>
      <div className="xp-press">
        {PRESS.map((p) => (
          <a
            key={p.url}
            className="xp-press-card"
            href={p.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
          >
            <span className="xp-press-meta">
              {p.outlet} · {p.date}
            </span>
            <span className="xp-press-title">{p.title}</span>
            <span className="xp-press-excerpt">{p.excerpt}</span>
            <span className="xp-press-cta">Read ↗</span>
          </a>
        ))}
      </div>
      <p className="xp-note">
        A sustainable alternative to single-use plastic straws, launched ahead of New York City&apos;s straw ban.{" "}
        <XLink href={PRESS[0].url}>Competition results ↗</XLink>
      </p>
    </div>
  );
}
