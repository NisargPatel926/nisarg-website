"use client";

import React, { useEffect, useRef, useState } from "react";
import GatewayDemo from "./GatewayDemo";
import ModelLaunches from "./ModelLaunches";
import OrchestrateDemo from "./OrchestrateDemo";
import { BobPackages, CustomRuntimes, GovernanceHub, PricingGTM, SeaStraws, StrategyOps, WeaveGrid } from "./Visuals";
import { Figures, Specimen } from "../site/journal";
import MorphIndicator from "../nav/MorphIndicator";

interface Project {
  id: string;
  label: string;
  headline: string;
  /** More of the story from the resume; **figures** are bolded. */
  detail?: string;
  metrics?: [string, string][];
  view: () => React.ReactNode;
}
interface Role {
  id: string;
  org: string;
  title: string;
  dates: string;
  place: string;
  projects: Project[];
}
interface Category {
  id: string;
  label: string;
  roles: Role[];
}

export const CATEGORIES: Category[] = [
  {
    id: "ibm",
    label: "Product · IBM",
    roles: [
      {
        id: "bob",
        org: "IBM",
        title: "Product Manager, IBM Bob",
        dates: "Sep 2026 – Present",
        place: "New York, NY",
        projects: [
          {
            id: "bob",
            label: "Premium packages",
            headline:
              "Incubating an SAP ABAP premium package for IBM Bob, IBM's agentic AI coding platform, and defining product strategy across its premium packages.",
            detail: "Partnering with engineering, marketing, and sales on positioning, pricing, and launch benchmarks.",
            view: () => <BobPackages />,
          },
        ],
      },
      {
        id: "observability",
        org: "IBM",
        title: "Product Manager, Observability & AI Governance",
        dates: "Jan 2026 – Aug 2026",
        place: "New York, NY",
        projects: [
          {
            id: "monitoring",
            label: "Agent monitoring",
            headline:
              "Led the redesign of agent monitoring in watsonx Orchestrate, delivering LLM-as-a-Judge quality metrics and trace-level drill-down.",
            detail: "Built with engineering and design: an LLM judge scores the quality of each agent's answers, and any conversation can be opened down to its individual trace.",
            metrics: [["~20%", "more weekly active usage of the monitoring dashboard"]],
            view: () => <OrchestrateDemo />,
          },
          {
            id: "governance",
            label: "Governance connectors",
            headline:
              "Shipped watsonx.governance connectors that ingest agent metrics from other platforms as compliance evidence for controls and policies.",
            view: () => <GovernanceHub />,
          },
        ],
      },
      {
        id: "inference",
        org: "IBM",
        title: "Product Manager, Inference",
        dates: "May 2024 – Dec 2025",
        place: "New York, NY",
        projects: [
          {
            id: "models",
            label: "Model launches",
            headline:
              "Owned the inference API roadmap: prioritized model releases and partnerships on enterprise demand, pipeline and competitive gaps, and coordinated each launch.",
            detail: "Each launch was coordinated across engineering, legal, marketing, and sales enablement.",
            metrics: [["1100%", "growth in token usage on the inference API"]],
            view: () => <ModelLaunches />,
          },
          {
            id: "gateway",
            label: "AI Gateway",
            headline:
              "Found multi-model orchestration as a critical unmet need, then led the zero-to-one build of an AI Gateway with load balancing, rate limiting and access controls.",
            metrics: [
              ["$7.5M+", "pipeline contributed"],
              ["20+", "enterprise customer interviews"],
              ["4 + 1", "engineers and designer"],
            ],
            view: () => <GatewayDemo />,
          },
          {
            id: "runtimes",
            label: "Custom runtimes",
            headline:
              "Launched bring-your-own custom runtimes backed by a registry of certified vLLM builds, so enterprises can run their own models.",
            metrics: [["~2 mo", "new-model lag eliminated for large on-prem accounts"]],
            view: () => <CustomRuntimes />,
          },
          {
            id: "pricing",
            label: "Pricing & GTM",
            headline:
              "Defined pricing and go-to-market strategy for watsonx's LLM portfolio, backed by cost-per-token GPU benchmarking.",
            detail: "Developed small-model messaging for enterprise buyers, adopted by sales and marketing for enablement and demos.",
            view: () => <PricingGTM />,
          },
        ],
      },
    ],
  },
  {
    id: "strategy",
    label: "Product Strategy",
    roles: [
      {
        id: "strategy",
        org: "IBM",
        title: "Product Strategy & Operations, Data & AI",
        dates: "Jan 2020 – Dec 2022",
        place: "Armonk, NY",
        projects: [
          {
            id: "strategy",
            label: "Highlights",
            headline:
              "Three years shaping strategy for IBM's Data & AI business, promoted from Associate to Senior Associate to Manager.",
            view: () => <StrategyOps />,
          },
        ],
      },
    ],
  },
  {
    id: "startups",
    label: "Startups",
    roles: [
      {
        id: "seastraws",
        org: "SeaStraws",
        title: "Co-Founder & Chief Strategy Officer",
        dates: "May 2018 – Jan 2020",
        place: "New York, NY",
        projects: [
          {
            id: "seastraws",
            label: "Founding story",
            headline:
              "Validated product-market fit with restaurants and retailers and built go-to-market and supply chain from zero.",
            view: () => <SeaStraws />,
          },
        ],
      },
      {
        id: "weavegrid",
        org: "WeaveGrid",
        title: "Master's Summer Intern",
        dates: "May 2023 – Aug 2023",
        place: "San Francisco, CA",
        projects: [
          {
            id: "weavegrid",
            label: "Driver compliance",
            headline:
              "Turned customer discovery into a prioritized opportunity framework, then built a driver compliance scoring model and dashboard.",
            view: () => <WeaveGrid />,
          },
        ],
      },
    ],
  },
];

/** Every id `experience <id>` accepts: categories, roles and projects. */
export const EXPERIENCE_TOPICS = Array.from(
  new Set(CATEGORIES.flatMap((c) => [c.id, ...c.roles.flatMap((r) => [r.id, ...r.projects.map((p) => p.id)])])),
);

function locate(topic?: string) {
  const t = topic?.toLowerCase();
  for (let ci = 0; ci < CATEGORIES.length; ci++) {
    const c = CATEGORIES[ci];
    if (t === c.id) return { ci, ri: 0, pi: 0 };
    for (let ri = 0; ri < c.roles.length; ri++) {
      const r = c.roles[ri];
      if (t === r.id) return { ci, ri, pi: 0 };
      const pi = r.projects.findIndex((p) => p.id === t);
      if (pi >= 0) return { ci, ri, pi };
    }
  }
  // default: the most visual piece of the most recent PM work
  return { ci: 0, ri: 1, pi: 0 };
}

export default function ExperienceExplorer({
  initial,
  onPlainText,
  onNavigate,
}: {
  initial?: string;
  /** Shows the same history as a plain-text resume. */
  onPlainText?: () => void;
  /** Called with the project id whenever the reader picks another view. */
  onNavigate?: (projectId: string) => void;
}) {
  const start = locate(initial);
  const [ci, setCi] = useState(start.ci);
  const [ri, setRi] = useState(start.ri);
  const [pi, setPi] = useState(start.pi);
  const contentRef = useRef<HTMLDivElement>(null);
  const rolesRef = useRef<HTMLDivElement>(null);
  const catsRef = useRef<HTMLDivElement>(null);
  const projectsRef = useRef<HTMLDivElement>(null);
  const first = useRef(true);

  const cat = CATEGORIES[ci];
  const role = cat.roles[ri];
  const project = role.projects[pi];

  // On phones the roles are a swipeable strip: keep the chosen one in view.
  useEffect(() => {
    const strip = rolesRef.current;
    const active = strip?.querySelector<HTMLElement>(".xp-role.is-active");
    if (strip && active && strip.scrollWidth > strip.clientWidth) strip.scrollLeft = active.offsetLeft - 4;
  }, [ci, ri]);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    // keep the newly chosen view in sight inside the panel's scroll area
    contentRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    onNavigate?.(CATEGORIES[ci].roles[ri].projects[pi].id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ci, ri, pi]);

  const pickCategory = (i: number) => {
    setCi(i);
    setRi(0);
    setPi(0);
  };
  const pickRole = (i: number) => {
    setRi(i);
    setPi(0);
  };

  return (
    <div className="xp-root">
      <div className="xp-cats" role="tablist" aria-label="Experience categories" ref={catsRef}>
        <MorphIndicator containerRef={catsRef} activeKey={cat.id} variant="underline" />
        {CATEGORIES.map((c, i) => (
          <button key={c.id} type="button" role="tab" aria-selected={i === ci} data-morph-key={c.id} className={`xp-cat ${i === ci ? "is-active" : ""}`} onClick={() => pickCategory(i)}>
            {c.label}
          </button>
        ))}
        {onPlainText && (
          <button type="button" className="xp-textbtn xp-cats-end" onClick={onPlainText}>
            Plain text
          </button>
        )}
      </div>

      <div className="xp-roles" role="tablist" aria-label="Roles" ref={rolesRef}>
        {cat.roles.map((r, i) => (
          <button key={r.id} type="button" role="tab" aria-selected={i === ri} className={`xp-role ${i === ri ? "is-active" : ""}`} onClick={() => pickRole(i)}>
            <span className="xp-role-org">{r.org}</span>
            <span className="xp-role-title">{r.title}</span>
            <span className="xp-role-dates">{r.dates}</span>
          </button>
        ))}
      </div>

      <div className="xp-content" ref={contentRef}>
        {role.projects.length > 1 && (
          <div className="xp-projects" role="tablist" aria-label={`Projects as ${role.title}`} ref={projectsRef}>
            <MorphIndicator containerRef={projectsRef} activeKey={project.id} />
            {role.projects.map((p, i) => (
              <button key={p.id} type="button" role="tab" aria-selected={i === pi} data-morph-key={p.id} className={`xp-project ${i === pi ? "is-active" : ""}`} onClick={() => setPi(i)}>
                {p.label}
              </button>
            ))}
          </div>
        )}
        <article key={`${role.id}-${project.id}`} className="xp-entry">
          <div className="xp-entry-text">
            <p className="xp-entry-headline">{project.headline}</p>
            {project.detail && (
              <p className="xp-entry-detail">
                <Figures text={project.detail} />
              </p>
            )}
          </div>
          {project.metrics && (
            <div className="xp-entry-specimens">
              {project.metrics.map(([v, l], i) => (
                <Specimen key={l} no={i + 1} value={v} label={l} />
              ))}
            </div>
          )}
        </article>
        <figure key={project.id} className="xp-view xp-plate">
          <figcaption className="xp-plate-cap">
            <span className="xp-plate-no">Plate</span> A sketch of the work. Try it out.
          </figcaption>
          {project.view()}
        </figure>
      </div>

      <div className="xp-hint">
        The address bar follows along, so you can share a link straight to any project.
        {onPlainText && (
          <>
            {" "}Prefer plain text?{" "}
            <button type="button" className="xp-textbtn" onClick={onPlainText}>
              Read it as a resume
            </button>
          </>
        )}
      </div>
    </div>
  );
}
