"use client";

import React, { useEffect, useRef, useState } from "react";
import { Figures, PixelArt, RESUME_PDF, Rule, Stat, asset } from "./journal";

export const GITHUB_URL = "https://github.com/NisargPatel926";
export const LINKEDIN_URL = "https://www.linkedin.com/in/nisarg-rajesh-patel/";


/** The resume, with **figures** marked the way the PDF bolds them. */
export const SUMMARY =
  "Product leader with **5+** years shipping AI/ML products in enterprise and startup settings, with deep expertise in LLM inference, AI agents, and AI governance. Track record of zero-to-one launches that drive revenue and usage growth, aligning engineering, design, sales, and marketing around a clear roadmap and using data to make high-conviction product decisions.";

const PERSONAL =
  "I’m passionate about building anything and all from the ground up, and solving strategic problems through data and AI. I’m eager to learn about and become further involved in this little segment of world history marked by rapid technological transformation :)";

interface ResumeRole {
  title: string;
  dates: string;
  ladder?: string;
  bullets: string[];
}
interface ResumeOrg {
  org: string;
  note?: string;
  place: string;
  roles: ResumeRole[];
}

export const RESUME_ORGS: ResumeOrg[] = [
  {
    org: "IBM",
    place: "New York, NY",
    roles: [
      {
        title: "Product Manager, IBM Bob",
        dates: "Sep 2026 – Present",
        bullets: [
          "Incubating an SAP ABAP premium package for IBM Bob, IBM’s agentic AI coding platform, and defining product strategy across its premium packages (Java modernization, IBM i, IBM Z, SAP, DevSecOps), partnering with engineering, marketing, and sales on positioning, pricing, and launch benchmarks",
        ],
      },
      {
        title: "Product Manager, Observability and AI Governance",
        dates: "Jan 2026 – Aug 2026",
        bullets: [
          "Led the redesign of agent monitoring in watsonx with engineering and design, delivering LLM-as-a-Judge (LLMaaJ) quality metrics and trace-level drill-down, driving a **~20%** increase in weekly active usage of the monitoring dashboard",
          "Shipped watsonx.governance connectors to agent and observability platforms (Azure AI Foundry, AWS Bedrock, Langfuse, Arize), ingesting agent metrics as compliance evidence for governance controls and policies; adopted by **12** enterprise accounts governing **200+** agents",
        ],
      },
      {
        title: "Product Manager, Inference",
        dates: "May 2024 – Dec 2025",
        bullets: [
          "Owned the inference API product roadmap, prioritizing model releases and partnerships (Meta Llama, Mistral, IBM Granite, Cerebras, DeepSeek) on enterprise demand, sales pipeline, and competitive gaps, and coordinating launches across engineering, legal, marketing, and sales enablement — driving **1100%** growth in token usage",
          "Identified multi-model orchestration as a critical unmet need through **20+** enterprise customer interviews; led zero-to-one build of an AI Gateway with load balancing, rate limiting, and access controls with a team of four engineers and one designer — contributing to **$7.5M+** in pipeline",
          "Defined requirements and pricing for bring-your-own-model hosted inference and, with engineering, launched bring-your-own custom runtimes backed by a registry of certified vLLM builds, letting enterprises run their own models and eliminating a **~2-month** lag in new-model availability for large on-prem accounts",
          "Defined pricing and GTM strategy for watsonx’s LLM portfolio, backed by cost-per-token GPU benchmarking; developed small-model messaging for enterprise buyers, adopted by sales and marketing for enablement and demos",
        ],
      },
    ],
  },
  {
    org: "WeaveGrid",
    note: "Series B EV Charging Startup",
    place: "San Francisco, CA",
    roles: [
      {
        title: "Master’s Summer Intern",
        dates: "May 2023 – Aug 2023",
        bullets: [
          "Synthesized **15+** customer discovery interviews into a prioritized opportunity framework, then built a driver compliance scoring model and dashboard across **10+** utility programs",
        ],
      },
    ],
  },
  {
    org: "IBM",
    place: "Armonk, NY",
    roles: [
      {
        title: "Product Strategy & Operations, Data & AI",
        dates: "Jan 2020 – Dec 2022",
        ladder: "Associate → Senior Associate → Manager",
        bullets: [
          "Defined requirements and led the redesign of an internal NLP-driven analyst insights product, driving a **45%** increase in monthly active users",
          "Built the Cloud Pak for Data business case across three GTM and pricing pathways, informing the packaging strategy leadership adopted",
          "Built a causal rule mining model that surfaced **$7M** in untapped cross-sell revenue across the Data & AI portfolio",
          "Shaped portfolio strategy for IBM’s **$5B** Data & AI business, including a performance framework the CFO adopted for budget allocation across **30** products",
        ],
      },
    ],
  },
  {
    org: "SeaStraws",
    place: "New York, NY",
    roles: [
      {
        title: "Co-Founder & Chief Strategy Officer",
        dates: "May 2018 – Jan 2020",
        bullets: [
          "Validated product-market fit through customer discovery with restaurants and retailers; built GTM and supply chain strategy from zero, scaling distribution to **600+** clients nationwide",
          "Raised **$250K** pre-seed from Quake Capital (Spring 2019 accelerator) and won Grand Prize (**$50K**) in NYU’s $300K Entrepreneurs Challenge out of 243 teams by defining market opportunity and product vision for a sustainable alternative to single-use plastic straws",
        ],
      },
    ],
  },
];

const SKILLS = [
  { group: "Languages", items: ["Python", "SQL", "R"] },
  { group: "Analytics", items: ["Excel", "Tableau", "Mode", "Looker", "Amplitude"] },
  { group: "Design & Prototyping", items: ["Claude Code", "Figma"] },
];

export const EMAIL = "nisarg.r.patel98@gmail.com";

export function ExtLink({ href, children, className = "forest-link" }: { href: string; children: React.ReactNode; className?: string }) {
  return (
    <a className={className} href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}

const IMPACT: [string, string][] = [
  ["1100%", "growth in token usage on the inference API"],
  ["$7.5M+", "pipeline contributed by the AI Gateway launch"],
  ["20%", "lift in weekly active users of agent monitoring"],
];

const EDUCATION = [
  { school: "Columbia University", degree: "M.S. in Applied Analytics", when: "May 2024", where: "New York, NY" },
  {
    school: "New York University, Leonard N. Stern School of Business",
    degree: "B.S., Concentrations in Finance and Data Science",
    when: "Dec 2019",
    where: "New York, NY",
  },
];

function Education() {
  return (
    <>
      {EDUCATION.map((e) => (
        <div key={e.school} className="pn-edu">
          <div className="pn-edu-school">{e.school}</div>
          <div className="pn-edu-degree">{e.degree}</div>
          <div className="pn-edu-meta">
            {e.when} · {e.where}
          </div>
        </div>
      ))}
    </>
  );
}

function Skills() {
  return (
    <>
      {SKILLS.map((s) => (
        <div key={s.group} className="pn-skill">
          <div className="pn-skill-group">{s.group}</div>
          <div className="pn-chips">
            {s.items.map((i) => (
              <span key={i} className="pn-chip">
                {i}
              </span>
            ))}
          </div>
        </div>
      ))}
    </>
  );
}

function PdfLink({ className = "pn-btn" }: { className?: string }) {
  return (
    <a className={className} href={asset(RESUME_PDF)} download="Nisarg_Patel_Resume.pdf">
      Download PDF
      <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M8 2.5v8M4.5 7.5 8 11l3.5-3.5M3 13.5h10" />
      </svg>
    </a>
  );
}

export function AboutSection({ onOpen }: { onOpen: (id: "experience" | "creative" | "contact") => void }) {
  return (
    <div className="pn-about">
      <p className="pn-lead">
        <Figures text={SUMMARY} />
      </p>
      <div className="pn-impact">
        {IMPACT.map(([v, l]) => (
          <Stat key={l} value={v} label={l} />
        ))}
      </div>
      {/* the book from the bench, open */}
      <div className="pn-book">
        <section>
          <h3 className="pn-h3">Education</h3>
          <Education />
        </section>
        <section>
          <h3 className="pn-h3">Skills</h3>
          <Skills />
        </section>
      </div>
      <p className="pn-note">{PERSONAL}</p>
      <div className="pn-actions">
        <button type="button" className="pn-btn is-primary" onClick={() => onOpen("experience")}>
          See my experience
        </button>
        <PdfLink />
        <ExtLink href={LINKEDIN_URL} className="pn-btn">
          LinkedIn ↗
        </ExtLink>
        <ExtLink href={GITHUB_URL} className="pn-btn">
          GitHub ↗
        </ExtLink>
      </div>
    </div>
  );
}

/** The island under falling snow, as a postage stamp. */
const STAMP = [
  "w.ww.ww.ww.ww.w",
  "wwwwwwwwwwwwwww",
  ".wbbbbbbbbbbbw.",
  "wwbbsbbbbbbsbww",
  "wwbbbbbsbbbbbww",
  ".wbbbbsssbbbbw.",
  "wwbsbssgssbbbww",
  "wwbbssggsssbsww",
  ".wbssgggggssbw.",
  "wwbppppppppprww",
  "wwbbpppppppbbww",
  ".wbsbbpppbbbsw.",
  "wwbbbbbpbbsbbww",
  "wwbbbsbbbbbbbww",
  ".wbbbbbbbbbbbw.",
  "wwwwwwwwwwwwwww",
  "w.ww.ww.ww.ww.w",
];
const STAMP_COLORS = { w: "#ecd6ae", b: "#5b86c4", s: "#f4f9ff", g: "#93abd2", p: "#6b4a55", r: "#6b4a55" };

/** A letter with the address already on it, ready to copy: no mail app needed. */
function EmailCard() {
  const [state, setState] = useState<"idle" | "copied" | "manual">("idle");
  const addrRef = useRef<HTMLAnchorElement>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const copy = async () => {
    window.clearTimeout(timer.current);
    try {
      await navigator.clipboard.writeText(EMAIL);
      setState("copied");
    } catch {
      // no clipboard access (older browsers, some embeds): select it so Ctrl/Cmd+C works
      const el = addrRef.current;
      const sel = window.getSelection();
      if (el && sel) {
        const range = document.createRange();
        range.selectNodeContents(el);
        sel.removeAllRanges();
        sel.addRange(range);
      }
      setState("manual");
    }
    timer.current = window.setTimeout(() => setState("idle"), 2600);
  };
  return (
    <div className="pn-letter">
      <span className="pn-letter-to">To Nisarg Patel</span>
      <PixelArt rows={STAMP} colors={STAMP_COLORS} className="pn-stamp" />
      <a ref={addrRef} className="pn-letter-addr" href={`mailto:${EMAIL}`}>
        {EMAIL}
      </a>
      <button type="button" className={`pn-btn pn-copy ${state === "copied" ? "is-done" : ""}`} onClick={copy}>
        {state === "copied" ? (
          <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m3.5 8.5 3 3 6-7" />
          </svg>
        ) : (
          <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" aria-hidden="true">
            <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" />
            <path d="M10.5 3.5v-.5a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h.5" />
          </svg>
        )}
        {state === "copied" ? "Copied" : "Copy"}
      </button>
      <p className="pn-letter-status" role="status">
        {state === "copied" && "Email address copied."}
        {state === "manual" && "Selected. Press Ctrl+C (or ⌘C) to copy."}
      </p>
    </div>
  );
}

export function ContactSection() {
  return (
    <div className="pn-contact">
      <p className="pn-lead pn-lead-sm">Email is the quickest way to reach me. I read everything.</p>
      <EmailCard />
      <div className="pn-actions">
        <ExtLink href={LINKEDIN_URL} className="pn-btn">
          LinkedIn ↗
        </ExtLink>
        <ExtLink href={GITHUB_URL} className="pn-btn">
          GitHub ↗
        </ExtLink>
        <PdfLink />
      </div>
    </div>
  );
}

export function ResumeText({ onBack }: { onBack: () => void }) {
  return (
    <div className="pn-resume">
      <div className="pn-resume-bar">
        <button type="button" className="xp-textbtn" onClick={onBack}>
          ← Back to the visual tour
        </button>
        <PdfLink className="pn-btn is-primary" />
      </div>
      <p className="pn-lead pn-lead-sm">
        <Figures text={SUMMARY} />
      </p>
      <Rule />
      <h3 className="pn-h3">Experience</h3>
      {RESUME_ORGS.map((o, i) => (
        <section key={i} className="rs-org">
          <header className="rs-org-head">
            <h4 className="rs-org-name">
              {o.org}
              {o.note && <span className="rs-org-note"> · {o.note}</span>}
            </h4>
            <span className="rs-place">{o.place}</span>
          </header>
          {o.roles.map((r) => (
            <div key={r.title} className="rs-role">
              <div className="rs-role-head">
                <h5 className="rs-role-title">{r.title}</h5>
                <span className="rs-dates">{r.dates}</span>
              </div>
              {r.ladder && <div className="rs-ladder">{r.ladder}</div>}
              <ul className="rs-bullets">
                {r.bullets.map((b) => (
                  <li key={b}>
                    <Figures text={b} />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      ))}
      <Rule />
      <div className="pn-cols">
        <section>
          <h3 className="pn-h3">Education</h3>
          <Education />
        </section>
        <section>
          <h3 className="pn-h3">Skills</h3>
          <Skills />
        </section>
      </div>
    </div>
  );
}
