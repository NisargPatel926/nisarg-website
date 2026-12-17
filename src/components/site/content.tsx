"use client";

import React, { useState } from "react";

export const GITHUB_URL = "https://github.com/NisargPatel926";
export const LINKEDIN_URL = "https://www.linkedin.com/in/nisarg-rajesh-patel/";

export const PROJECTS = [
  {
    name: "Civic Search",
    url: "https://github.com/NisargPatel926/civic-search",
    blurb:
      "Pick the issues you care about and drop in your address to get one page: the reporting to read, bills moving at every level of government, laws already on the books, and the people you can call — all drawn as a relationship map.",
  },
  {
    name: "AO Community Closet",
    url: "https://ao-community-closet.netlify.app/",
    blurb:
      "A small lending marketplace for a friend group: people list clothes and other things with photos, and friends borrow them by adding to a cart and checking out.",
  },
];

export const RESUME = {
  education: [
    'Columbia University — New York, NY',
    '  • Master of Science in Applied Analytics (May 2024)',
    '',
    'New York University, Leonard N. Stern School of Business — New York, NY',
    '  • B.S., Concentrations in Finance and Data Science (Dec 2019)'
  ],
  experience: [
    'IBM — New York, NY',
    '',
    '  Product Manager, IBM Bob (Sep 2026 – Present)',
    '    • Incubating an SAP ABAP premium package for IBM Bob, IBM’s agentic AI coding platform, and defining product strategy across its premium packages (Java modernization, IBM i, IBM Z, SAP, DevSecOps), partnering with engineering, marketing, and sales on positioning, pricing, and launch benchmarks',
    '',
    '  Product Manager, Observability and AI Governance (Jan 2026 – Aug 2026)',
    '    • Led the redesign of agent monitoring in watsonx Orchestrate with engineering and design, delivering LLM-as-a-Judge (LLMaaJ) quality metrics and trace-level drill-down, driving a ~20% increase in weekly active usage of the monitoring dashboard',
    '    • Shipped watsonx.governance connectors to agent and observability platforms (Azure AI Foundry, AWS Bedrock, Langfuse, Arize), ingesting agent metrics as compliance evidence for governance controls and policies; adopted by 12 enterprise accounts governing 200+ agents',
    '',
    '  Product Manager, Inference (May 2024 – Dec 2025)',
    '    • Owned the inference API product roadmap, prioritizing model releases and partnerships (Meta Llama, Mistral, IBM Granite, Cerebras, DeepSeek) on enterprise demand, sales pipeline, and competitive gaps, and coordinating launches across engineering, legal, marketing, and sales enablement — driving 1100% growth in token usage',
    '    • Identified multi-model orchestration as a critical unmet need through 20+ enterprise customer interviews; led zero-to-one build of an AI Gateway with load balancing, rate limiting, and access controls with a team of four engineers and one designer — contributing to $7.5M+ in pipeline',
    '    • Defined requirements and pricing for bring-your-own-model hosted inference and, with engineering, launched bring-your-own custom runtimes backed by a registry of certified vLLM builds, letting enterprises run their own models and eliminating a ~2-month lag in new-model availability for large on-prem accounts',
    '    • Defined pricing and GTM strategy for watsonx’s LLM portfolio, backed by cost-per-token GPU benchmarking; developed small-model messaging for enterprise buyers, adopted by sales and marketing for enablement and demos',
    '',
    'WeaveGrid — Series B EV Charging Startup — San Francisco, CA',
    '',
    '  Master’s Summer Intern (May 2023 – Aug 2023)',
    '    • Synthesized 15+ customer discovery interviews into a prioritized opportunity framework, then built a driver compliance scoring model and dashboard across 10+ utility programs',
    '',
    'IBM — Armonk, NY',
    '',
    '  Product Strategy & Operations, Data & AI (Jan 2020 – Dec 2022)',
    '  Associate → Senior Associate → Manager',
    '    • Defined requirements and led the redesign of an internal NLP-driven analyst insights product, driving a 45% increase in monthly active users',
    '    • Built the Cloud Pak for Data business case across three GTM and pricing pathways, informing the packaging strategy leadership adopted',
    '    • Built a causal rule mining model that surfaced $7M in untapped cross-sell revenue across the Data & AI portfolio',
    '    • Shaped portfolio strategy for IBM’s $5B Data & AI business, including a performance framework the CFO adopted for budget allocation across 30 products',
    '',
    'SeaStraws — New York, NY',
    '',
    '  Co-Founder & Chief Strategy Officer (May 2018 – Jan 2020)',
    '    • Validated product-market fit through customer discovery with restaurants and retailers; built GTM and supply chain strategy from zero, scaling distribution to 600+ clients nationwide',
    '    • Raised $250K pre-seed from Quake Capital (Spring 2019 accelerator) and won Grand Prize ($50K) in NYU’s $300K Entrepreneurs Challenge out of 243 teams by defining market opportunity and product vision for a sustainable alternative to single-use plastic straws'
  ],
  skills: [
    'Languages: Python, SQL, R',
    'Analytics: Excel, Tableau, Mode, Looker, Amplitude',
    'Design & Prototyping: Claude Code, Figma'
  ],
  about: [
    'Product leader with 5+ years shipping AI/ML products in enterprise and startup settings, with deep expertise in LLM inference, AI agents, and AI governance. Track record of zero-to-one launches that drive revenue and usage growth, aligning engineering, design, sales, and marketing around a clear roadmap and using data to make high-conviction product decisions.',
    '',
    'I’m passionate about building anything and all from the ground up, and solving strategic problems through data and AI. I’m eager to learn about and become further involved in this little segment of world history marked by rapid technological transformation :)'
  ],
};

export function ExtLink({ href, children, className = "forest-link" }: { href: string; children: React.ReactNode; className?: string }) {
  return (
    <a className={className} href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}

/** Leading spaces indent a line; "• " bullets get a hanging indent so wrapped text lines up. */
function Lines({ lines }: { lines: string[] }) {
  return (
    <>
      {lines.map((line, i) => {
        const [, pad, bullet, rest] = line.match(/^(\s*)(•\s)?(.*)$/) ?? ["", "", undefined, line];
        const indent = pad.length + (bullet ? 2 : 0);
        return (
          <div key={i} style={{ paddingLeft: `${indent}ch`, textIndent: bullet ? "-2ch" : undefined }}>
            {bullet}
            {rest || "\u00a0"}
          </div>
        );
      })}
    </>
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

export function AboutSection({ onOpen }: { onOpen: (id: "experience" | "projects" | "contact") => void }) {
  const skills = RESUME.skills.map((l) => {
    const [group, list] = l.split(": ");
    return { group, items: list.split(", ") };
  });
  return (
    <div className="pn-about">
      <p className="pn-lead">{RESUME.about[0]}</p>
      <div className="pn-impact">
        {IMPACT.map(([v, l]) => (
          <div key={l} className="pn-stat">
            <div className="pn-stat-value">{v}</div>
            <div className="pn-stat-label">{l}</div>
          </div>
        ))}
      </div>
      <div className="pn-cols">
        <section>
          <h3 className="pn-h3">Education</h3>
          {EDUCATION.map((e) => (
            <div key={e.school} className="pn-edu">
              <div className="pn-edu-school">{e.school}</div>
              <div className="pn-edu-degree">{e.degree}</div>
              <div className="pn-edu-meta">
                {e.when} · {e.where}
              </div>
            </div>
          ))}
        </section>
        <section>
          <h3 className="pn-h3">Skills</h3>
          {skills.map((s) => (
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
        </section>
      </div>
      <p className="pn-note">{RESUME.about[2]}</p>
      <div className="pn-actions">
        <button type="button" className="pn-btn is-primary" onClick={() => onOpen("experience")}>
          See my experience
        </button>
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

export function ProjectsSection() {
  return (
    <div className="pn-projects">
      <p className="pn-lead pn-lead-sm">Things I build on the side, mostly to learn something new.</p>
      <div className="pn-project-grid">
        {PROJECTS.map((p) => (
          <a key={p.name} className="pn-project" href={p.url} target="_blank" rel="noopener noreferrer">
            <div className="pn-project-name">
              {p.name} <span aria-hidden="true">↗</span>
            </div>
            <p>{p.blurb}</p>
            <div className="pn-project-host">{new URL(p.url).hostname.replace(/^www\./, "")}</div>
          </a>
        ))}
      </div>
      <div className="pn-actions">
        <ExtLink href={GITHUB_URL} className="pn-btn">
          More on GitHub ↗
        </ExtLink>
      </div>
    </div>
  );
}

export function ContactSection() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [sent, setSent] = useState(false);
  const send = (e: React.FormEvent) => {
    e.preventDefault();
    const body = `From: ${email}\n\n${message}`;
    window.location.href = `mailto:nisarg.r.patel98@gmail.com?subject=${encodeURIComponent("Hello from your website")}&body=${encodeURIComponent(body)}`;
    setSent(true);
  };
  return (
    <div className="pn-contact">
      <p className="pn-lead pn-lead-sm">Leave a note and your email client will open with it ready to send. I read everything.</p>
      <form className="pn-form" onSubmit={send}>
        <label className="pn-field">
          <span>Your email</span>
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder="you@example.com" />
        </label>
        <label className="pn-field">
          <span>Message</span>
          <textarea required rows={5} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Say hello…" />
        </label>
        <div className="pn-actions">
          <button type="submit" className="pn-btn is-primary">
            Write the email
          </button>
          <ExtLink href={LINKEDIN_URL} className="pn-btn">
            LinkedIn ↗
          </ExtLink>
          <ExtLink href={GITHUB_URL} className="pn-btn">
            GitHub ↗
          </ExtLink>
        </div>
        {sent && (
          <p className="pn-sent" role="status">
            Your email client should have opened with your message. If nothing happened, LinkedIn works too.
          </p>
        )}
      </form>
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
      </div>
      <div className="pn-resume-text">
        <Lines lines={RESUME.experience} />
      </div>
      <h3 className="pn-h3">Education</h3>
      <div className="pn-resume-text">
        <Lines lines={RESUME.education} />
      </div>
    </div>
  );
}
