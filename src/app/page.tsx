'use client';

import { useState, useRef, useEffect } from "react";
import React from "react";
import ForestBackground from "@/components/forest/ForestBackground";
import ExperienceExplorer, { EXPERIENCE_TOPICS } from "@/components/experience/ExperienceExplorer";
import MorphIndicator from "@/components/nav/MorphIndicator";
import SeasonIcon, { Season } from "@/components/nav/SeasonIcon";

const COLOR_PRIMARY = "#a9d18e"; // moss — echoed commands
const COLOR_ACCENT = "#e8c77a"; // sunlight gold — prompts & highlights
const COLOR_TEXT = "#e9efe3"; // pale birch
const COLOR_DIM = "#8fa89b"; // lichen

const GITHUB_URL = "https://github.com/NisargPatel926";
const LINKEDIN_URL = "https://www.linkedin.com/in/nisarg-rajesh-patel/";

const PROJECTS = [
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

function ExtLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a className="forest-link" href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}

const resume = {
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
  impact: [
    '1100%  growth in token usage on the inference API',
    '$7.5M+ pipeline contributed by the AI Gateway launch',
    '20%    lift in weekly active users of agent monitoring'
  ],
  about: [
    'Product leader with 5+ years shipping AI/ML products in enterprise and startup settings, with deep expertise in LLM inference, AI agents, and AI governance. Track record of zero-to-one launches that drive revenue and usage growth, aligning engineering, design, sales, and marketing around a clear roadmap and using data to make high-conviction product decisions.',
    '',
    'I’m passionate about building anything and all from the ground up, and solving strategic problems through data and AI. I’m eager to learn about and become further involved in this little segment of world history marked by rapid technological transformation :)'
  ],
};

// Commands listed by `help`, in order.
const HELP_COMMANDS = ["about", "experience", "resume", "projects", "education", "skills", "ideas", "contact", "clear", "help"];
// The quick-access buttons under the name, each themed after a season of the forest.
const NAV_COMMANDS: { cmd: string; label: string; season: Season; tone: string }[] = [
  { cmd: "about", label: "About", season: "spring", tone: "#b5dc8c" },
  { cmd: "experience", label: "Experience", season: "summer", tone: "#ecc770" },
  { cmd: "projects", label: "Projects", season: "autumn", tone: "#e89a5e" },
  { cmd: "resume", label: "Resume", season: "winter", tone: "#cfe4ee" },
  { cmd: "contact", label: "Contact", season: "bloom", tone: "#f0b3c6" },
];
// Commands that show something other than a section, so no button stays lit.
const UNNAVIGATED_COMMANDS = ["help", "education", "skills", "ideas", "impact", "github"];
// Commands a link like /#about or /#experience-gateway may open.
const HASH_COMMANDS = ["about", "experience", "resume", "projects", "education", "skills", "help"];

/** Runs a terminal command; provided by the page so buttons anywhere in the output can use it. */
const RunCommand = React.createContext<(cmd: string) => void>(() => {});

/** A command name you can click instead of typing. */
function Cmd({
  cmd,
  children,
  className = "forest-cmd",
  morphKey,
  current,
  tone,
}: {
  cmd: string;
  children?: React.ReactNode;
  className?: string;
  /** Lets a MorphIndicator find this button. */
  morphKey?: string;
  /** Marks the section that's on screen. */
  current?: boolean;
  tone?: string;
}) {
  const run = React.useContext(RunCommand);
  return (
    <button
      type="button"
      className={className}
      data-morph-key={morphKey}
      aria-current={current ? "true" : undefined}
      style={tone ? ({ "--tone": tone } as React.CSSProperties) : undefined}
      onClick={(e) => {
        e.stopPropagation();
        run(cmd);
      }}
    >
      {children ?? cmd}
    </button>
  );
}

const HELP_OUTPUT = (
  <>
    <div>Available commands (click one or type it):</div>
    <div className="forest-cmd-list">
      {HELP_COMMANDS.map((c) => (
        <Cmd key={c} cmd={c} />
      ))}
    </div>
    <div style={{ color: COLOR_DIM, marginTop: "0.75rem" }}>
      <Cmd cmd="experience" /> opens a visual tour of my work. Jump to a project with <Cmd cmd="experience gateway" />,{" "}
      <Cmd cmd="experience models" />, <Cmd cmd="experience monitoring" /> or <Cmd cmd="experience seastraws" />.{" "}
      <Cmd cmd="resume" /> prints it as plain text.
    </div>
  </>
);

/** Turns "#experience-gateway" into "experience gateway" when it names a command a link may open. */
function commandFromHash(hash: string, topics: string[]) {
  const h = decodeURIComponent(hash.replace(/^#/, "")).trim().toLowerCase();
  if (HASH_COMMANDS.includes(h)) return h;
  if (h.startsWith("experience-") && topics.includes(h.slice("experience-".length))) return h.replace("-", " ");
  return null;
}

/** Keeps the address bar pointing at what's on screen, without adding history entries. */
function setHash(cmd?: string) {
  const url = window.location.pathname + window.location.search + (cmd ? `#${cmd.replace(" ", "-")}` : "");
  window.history.replaceState(null, "", url);
}

// Blog/ideas section (simple in-memory for now)
const BLOG_ENTRIES: { title: string; content: string }[] = [];

const BLOG_ADMIN_PASSWORD = "Ni$arg11235";

function TerminalLine({ children, color = COLOR_TEXT }: { children: React.ReactNode; color?: string }) {
  return <div style={{ color }}>{children}</div>;
}

/** Name, tagline and section buttons; they sit above the terminal and never scroll away. */
function Header({ active }: { active: string | null }) {
  const cmdsRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const current = NAV_COMMANDS.find((n) => n.cmd === active);

  // On phones the buttons are a swipeable row: bring the lit one into view.
  useEffect(() => {
    const nav = navRef.current;
    const btn = active ? cmdsRef.current?.querySelector<HTMLElement>(`[data-morph-key="${active}"]`) : null;
    if (!nav || !btn || nav.scrollWidth <= nav.clientWidth) return;
    const n = nav.getBoundingClientRect();
    const b = btn.getBoundingClientRect();
    if (b.left < n.left || b.right > n.right) nav.scrollBy({ left: b.left - n.left - 12, behavior: "smooth" });
  }, [active]);

  return (
    <header className="forest-header">
      <div className="forest-title">
        Nisarg Patel
      </div>
      <div className="forest-subtitle" style={{ color: COLOR_ACCENT }}>
        Optimist · Lifelong Learner · Always Asking Questions
      </div>
      <nav className="forest-nav" aria-label="Sections" ref={navRef}>
        <div className="forest-nav-cmds" ref={cmdsRef}>
          <MorphIndicator containerRef={cmdsRef} activeKey={active} tone={current?.tone} nail />
          {NAV_COMMANDS.map(({ cmd, label, season, tone }) => (
            <Cmd
              key={cmd}
              cmd={cmd}
              className={`forest-nav-btn ${active === cmd ? "is-active" : ""}`}
              morphKey={cmd}
              current={active === cmd}
              tone={tone}
            >
              <SeasonIcon season={season} />
              {label}
            </Cmd>
          ))}
        </div>
        <div className="forest-links">
          <ExtLink href={GITHUB_URL}>GitHub ↗</ExtLink>
          <ExtLink href={LINKEDIN_URL}>LinkedIn ↗</ExtLink>
        </div>
      </nav>
    </header>
  );
}

const STARTUP_LINES = [
  <TerminalLine key="welcome" color={COLOR_DIM}>
    Pick a section above, or type <Cmd cmd="help" /> to see every command.
  </TerminalLine>
];

export default function Home() {
  const [lines, setLines] = useState(STARTUP_LINES);
  const [input, setInput] = useState("");
  const [contactMode, setContactMode] = useState<false | 'email' | 'message'>(false);
  const [contactEmail, setContactEmail] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const outputRef = useRef<HTMLDivElement>(null);
  const [blogEntries, setBlogEntries] = useState(BLOG_ENTRIES);
  const [blogMode, setBlogMode] = useState<false | 'password' | 'entry'>(false);
  const [newBlog, setNewBlog] = useState({ title: '', content: '' });
  // The visual experience explorer needs a wider, taller terminal.
  const [wide, setWide] = useState(false);
  // The section button that stays lit for what's on screen.
  const [section, setSection] = useState<string | null>(null);
  // When set, the next output is scrolled to its start (tall output) instead of the bottom.
  const anchorNext = useRef(false);
  // Clicked commands don't focus the prompt, so phones don't pop up a keyboard.
  const focusNext = useRef(true);
  // Lets buttons, links and the explorer run commands with the latest state.
  const commandRef = useRef<(cmd: string, fromUI?: boolean) => void>(() => {});
  const runFromUI = React.useCallback((cmd: string) => commandRef.current(cmd, true), []);

  useEffect(() => {
    if (focusNext.current) inputRef.current?.focus({ preventScroll: true });
    focusNext.current = true;
    const out = outputRef.current;
    if (!out) return;
    if (anchorNext.current) {
      anchorNext.current = false;
      // the echoed command is the second-to-last line
      const echo = out.lastElementChild?.previousElementSibling as HTMLElement | null;
      if (echo) {
        out.scrollTop += echo.getBoundingClientRect().top - out.getBoundingClientRect().top - 8;
        return;
      }
    }
    out.scrollTop = out.scrollHeight;
  }, [lines]);

  const openedFromHash = useRef(false);
  // Open the section a link points at (e.g. /#about, /#experience-gateway), on load and when the hash changes.
  useEffect(() => {
    const open = () => {
      const cmd = commandFromHash(window.location.hash, EXPERIENCE_TOPICS);
      if (cmd) commandRef.current(cmd, true);
    };
    if (!openedFromHash.current) {
      openedFromHash.current = true;
      open();
    }
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, []);

  // Leading spaces indent a line; "• " bullets get a hanging indent so wrapped text lines up.
  const renderLines = (lines: string[]) =>
    lines.map((line, i) => {
      const [, pad, bullet, rest] = line.match(/^(\s*)(•\s)?(.*)$/) ?? ["", "", undefined, line];
      const indent = pad.length + (bullet ? 2 : 0);
      return (
        <div key={i} style={{ color: COLOR_TEXT, paddingLeft: `${indent}ch`, textIndent: bullet ? "-2ch" : undefined }}>
          {bullet}
          {rest || "\u00a0"}
        </div>
      );
    });

  const handleCommand = (cmd: string, fromUI = false) => {
    let output: string | string[] | React.ReactNode | undefined = undefined;
    const command = cmd.trim();
    // A clicked command leaves any half-finished contact or ideas prompt.
    if (fromUI && (contactMode || blogMode)) {
      setContactMode(false);
      setContactEmail("");
      setBlogMode(false);
    }
    focusNext.current = !fromUI || command.toLowerCase() === "contact";
    if (fromUI) anchorNext.current = true;
    // Blog/ideas admin flow
    if (!fromUI && blogMode === 'password') {
      if (command === BLOG_ADMIN_PASSWORD) {
        setLines(prev => [
          ...prev,
          <TerminalLine key={prev.length + 'blog-auth'} color={COLOR_ACCENT}>Password accepted. Enter blog title (or type &apos;cancel&apos;):</TerminalLine>
        ]);
        setBlogMode('entry');
        return;
      } else if (command.toLowerCase() === 'cancel') {
        setLines(prev => [
          ...prev,
          <TerminalLine key={prev.length + 'blog-cancel'} color={COLOR_DIM}>Blog entry cancelled.</TerminalLine>
        ]);
        setBlogMode(false);
        setNewBlog({ title: '', content: '' });
        return;
      } else {
        setLines(prev => [
          ...prev,
          <TerminalLine key={prev.length + 'blog-auth-fail'} color={COLOR_ACCENT}>Incorrect password. Type &apos;ideas&apos; to try again.</TerminalLine>
        ]);
        setBlogMode(false);
        return;
      }
    }
    if (!fromUI && blogMode === 'entry') {
      if (command.toLowerCase() === 'cancel') {
        setLines(prev => [
          ...prev,
          <TerminalLine key={prev.length + 'blog-cancel'} color={COLOR_DIM}>Blog entry cancelled.</TerminalLine>
        ]);
        setBlogMode(false);
        setNewBlog({ title: '', content: '' });
        return;
      }
      if (!newBlog.title) {
        setNewBlog({ ...newBlog, title: command });
        setLines(prev => [
          ...prev,
          <TerminalLine key={prev.length + 'blog-title'} color={COLOR_ACCENT}>Title set. Enter blog content (or type &apos;cancel&apos;):</TerminalLine>
        ]);
        return;
      } else {
        setBlogEntries(prev => [...prev, { title: newBlog.title, content: command }]);
        setLines(prev => [
          ...prev,
          <TerminalLine key={prev.length + 'blog-added'} color={COLOR_ACCENT}>Blog entry added! Type &apos;ideas&apos; to view.</TerminalLine>
        ]);
        setBlogMode(false);
        setNewBlog({ title: '', content: '' });
        return;
      }
    }
    if (command.toLowerCase() === 'ideas') {
      setLines(prev => [
        ...prev,
        <TerminalLine key={prev.length + 'blog-header'} color={COLOR_PRIMARY}><span className="font-mono">--- Blog Entries ---</span></TerminalLine>,
        ...blogEntries.map((entry, i) => [
          <TerminalLine key={prev.length + 'blog-title-' + i} color={COLOR_ACCENT}>
            <span className="font-mono font-bold text-lg">{entry.title}</span>
          </TerminalLine>,
          <TerminalLine key={prev.length + 'blog-content-' + i}><span className="font-mono">{entry.content}</span></TerminalLine>,
          <TerminalLine key={prev.length + 'blog-split-' + i} color={COLOR_DIM}><span className="font-mono">{'='.repeat(40)}</span></TerminalLine>
        ]).flat(),
        <TerminalLine key={prev.length + 'blog-edit'} color={COLOR_DIM}>Type &apos;ideas admin&apos; to add a new entry (owner only).</TerminalLine>
      ]);
      return;
    }
    if (command.toLowerCase() === 'ideas admin') {
      setLines(prev => [
        ...prev,
        <TerminalLine key={prev.length + 'blog-pw'} color={COLOR_ACCENT}>Enter admin password (or type &apos;cancel&apos;):</TerminalLine>
      ]);
      setBlogMode('password');
      return;
    }
    if (!fromUI && contactMode === 'email') {
      setContactEmail(command);
      setLines(prev => [
        ...prev,
        <TerminalLine key={prev.length + "contact-email"} color={COLOR_PRIMARY}>
          <span className="font-mono">$ {cmd}</span>
        </TerminalLine>,
        <TerminalLine key={prev.length + "contact-msg-prompt"} color={COLOR_ACCENT}>
          Please enter your message and press Enter:
        </TerminalLine>
      ]);
      setContactMode('message');
      return;
    }
    if (!fromUI && contactMode === 'message') {
      // Send email via mailto with user email and message
      const mailto = `mailto:nisarg.r.patel98@gmail.com?subject=Contact%20from%20Terminal&body=From:%20${encodeURIComponent(contactEmail)}%0A%0A${encodeURIComponent(command)}`;
      window.open(mailto, '_blank');
      setLines(prev => [
        ...prev,
        <TerminalLine key={prev.length + "contact-msg"} color={COLOR_PRIMARY}>
          <span className="font-mono">$ {cmd}</span>
        </TerminalLine>,
        <TerminalLine key={prev.length + "contact-confirm"} color={COLOR_ACCENT}>
          Message sent! Your email client should have opened.<br/>Type <Cmd cmd="help" /> for more commands.
        </TerminalLine>
      ]);
      setContactMode(false);
      setContactEmail("");
      return;
    }
    const lower = command.toLowerCase();
    if (lower === "clear" || UNNAVIGATED_COMMANDS.includes(lower)) setSection(null);
    else if (lower.startsWith("experience")) setSection("experience");
    else if (NAV_COMMANDS.some((n) => n.cmd === lower)) setSection(lower);
    if (HASH_COMMANDS.includes(lower) || lower.startsWith("experience ")) setHash(lower);
    if (lower === "help") output = HELP_OUTPUT;
    else if (lower === "about") output = renderLines(resume.about);
    else if (lower === "education") output = renderLines(resume.education);
    else if (lower === "experience" || lower.startsWith("experience ")) {
      const topic = lower.slice("experience".length).trim();
      if (topic && !EXPERIENCE_TOPICS.includes(topic)) {
        output = (
          <>
            Unknown topic: {topic}
            {"\n"}Try one of:{" "}
            {EXPERIENCE_TOPICS.map((t, i) => (
              <React.Fragment key={t}>
                {i > 0 && ", "}
                <Cmd cmd={`experience ${t}`}>{t}</Cmd>
              </React.Fragment>
            ))}
          </>
        );
      } else {
        setWide(true);
        anchorNext.current = true;
        output = (
          <ExperienceExplorer initial={topic || undefined} onCommand={runFromUI} onNavigate={(id) => setHash(`experience ${id}`)} />
        );
      }
    }
    else if (lower === "resume") output = renderLines(resume.experience);
    else if (lower === "skills") output = renderLines(resume.skills);
    else if (lower === "impact") output = renderLines(resume.impact);
    else if (lower === "projects")
      output = (
        <>
          {PROJECTS.map((p) => (
            <div key={p.name} className="mb-3">
              <ExtLink href={p.url}>{p.name} ↗</ExtLink>
              <div style={{ paddingLeft: "2ch" }}>{p.blurb}</div>
            </div>
          ))}
          <div>More on <ExtLink href={GITHUB_URL}>GitHub ↗</ExtLink></div>
        </>
      );
    else if (lower === "github")
      output = <ExtLink href={GITHUB_URL}>github.com/NisargPatel926 ↗</ExtLink>;
    else if (lower === "contact") {
      setLines(prev => [
        ...prev,
        <TerminalLine key={prev.length + "contact-email-prompt"} color={COLOR_ACCENT}>
          Please enter your email address and press Enter:
        </TerminalLine>
      ]);
      setContactMode('email');
      return;
    }
    else if (lower === "clear") {
      setLines(STARTUP_LINES);
      setContactMode(false);
      setContactEmail("");
      setWide(false);
      setHash();
      return;
    } else if (command)
      output = (
        <>
          Command not found: {command}. Try <Cmd cmd="help" />.
        </>
      );
    if (output)
      setLines((prev) => [
        ...prev,
        <TerminalLine key={prev.length + "cmd"} color={COLOR_PRIMARY}>
          <span className="font-mono">$ {cmd}</span>
        </TerminalLine>,
        <TerminalLine key={prev.length + "out"}>{output}</TerminalLine>
      ]);
  };

  commandRef.current = handleCommand;

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!input.trim()) return;
    handleCommand(input);
    setInput("");
  };

  return (
    <main className="relative min-h-screen flex items-center justify-center px-4 py-10 overflow-hidden">
      <ForestBackground />
      <section
        className={`forest-glass relative z-10 w-full rounded-2xl p-5 sm:p-8 transition-[max-width] duration-500 ${wide ? "max-w-6xl" : "max-w-3xl"}`}
        onClick={() => {
          if (!window.getSelection()?.toString()) inputRef.current?.focus({ preventScroll: true });
        }}
      >
        <RunCommand.Provider value={runFromUI}>
          <Header active={section} />
        <div
          ref={outputRef}
          className={`forest-scroll relative ${wide ? "h-[50vh] sm:h-[60vh]" : "h-[42vh]"} overflow-y-auto whitespace-pre-wrap font-mono text-[15px] leading-relaxed mb-3 pr-2`}
          style={{ color: COLOR_TEXT }}
        >
          {lines}
        </div>
        <form onSubmit={handleSubmit} className="forest-prompt flex items-center gap-3 pt-3">
          <span style={{ color: COLOR_ACCENT }} className="font-mono">$</span>
          <input
            ref={inputRef}
            className="flex-1 bg-transparent outline-none border-none font-mono text-[15px]"
            style={{ color: COLOR_TEXT, caretColor: COLOR_ACCENT }}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            autoFocus
            spellCheck={false}
            autoComplete="off"
            aria-label="Terminal input"
          />
        </form>
        </RunCommand.Provider>
      </section>
    </main>
  );
}
