'use client';

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import IslandCanvas from "@/components/island/IslandCanvas";
import type { IslandScene } from "@/components/island/scene";
import { HEROES, HeroId } from "@/components/forest/heroes";
import { EXPERIENCE_TOPICS } from "@/components/experience/ExperienceExplorer";
import SeasonIcon from "@/components/nav/SeasonIcon";
import TreePanel, { PanelState } from "@/components/site/TreePanel";
import { ExtLink, GITHUB_URL, LINKEDIN_URL } from "@/components/site/content";
import { RESUME_PDF, asset } from "@/components/site/journal";

/** Reads links like /#about, /#experience-gateway or the older /#resume into a panel to open. */
function panelFromHash(hash: string): PanelState | null {
  const h = decodeURIComponent(hash.replace(/^#/, "")).trim().toLowerCase();
  if (!h) return null;
  if (h === "about" || h === "education" || h === "skills") return { id: "about" };
  if (h === "resume") return { id: "experience", text: true };
  if (h === "experience") return { id: "experience" };
  if (h.startsWith("experience-") && EXPERIENCE_TOPICS.includes(h.slice("experience-".length)))
    return { id: "experience", topic: h.slice("experience-".length) };
  if (h === "creative" || h === "contact") return { id: h };
  return null;
}

const hashFor = (p: PanelState | null) => {
  if (!p) return "";
  if (p.id !== "experience") return p.id;
  return p.text ? "resume" : p.topic ? `experience-${p.topic}` : "experience";
};

/** Keeps the address bar pointing at what's on screen, without adding history entries. */
function setHash(hash: string) {
  const url = window.location.pathname + window.location.search + (hash ? `#${hash}` : "");
  window.history.replaceState(null, "", url);
}

const indexOf = (id: HeroId) => HEROES.findIndex((h) => h.id === id);

export default function Home() {
  const [panel, setPanel] = useState<PanelState | null>(null);
  const [closeSignal, setCloseSignal] = useState(0);
  // the season under the cursor or keyboard focus: it lifts and its placard comes up
  const [hot, setHot] = useState<HeroId | null>(null);
  // the season the camera is flying to or sitting in
  const [away, setAway] = useState<HeroId | null>(null);
  // the closing panel is landing on its placard: show the placard so the two cross-fade
  const [landing, setLanding] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const sceneRef = useRef<IslandScene | null>(null);
  const signs = useRef<(HTMLButtonElement | null)[]>([]);
  const links = useRef<(HTMLButtonElement | null)[]>([]);
  const returnFocus = useRef<HeroId | null>(null);
  const awayRef = useRef<HeroId | null>(null);
  const panelRef = useRef<PanelState | null>(null);
  panelRef.current = panel;
  const cool = useRef(0);

  useLayoutEffect(() => {
    setReducedMotion(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, []);

  const goTo = useCallback((id: HeroId | null) => {
    awayRef.current = id;
    setAway(id);
  }, []);

  const warm = useCallback((id: HeroId | null) => {
    window.clearTimeout(cool.current);
    if (id) setHot(id);
    // a moment's grace, so moving from the trees up to their placard doesn't drop it
    else cool.current = window.setTimeout(() => setHot(null), 140);
  }, []);
  const warmIndex = useCallback((i: number) => warm(i < 0 ? null : HEROES[i].id), [warm]);

  useEffect(() => {
    sceneRef.current?.highlight(hot ? indexOf(hot) : -1);
  }, [hot]);

  /** Keep the placards over their seasons as the island moves. */
  const onFrame = useCallback(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    signs.current.forEach((el, i) => {
      if (!el) return;
      const p = scene.sign(i);
      const w = el.offsetWidth / 2 + 8;
      const x = Math.min(window.innerWidth - w, Math.max(w, p.x));
      el.style.left = `${Math.round(x)}px`;
      el.style.top = `${Math.round(Math.max(el.offsetHeight + 8, p.y))}px`;
    });
  }, []);

  const onScene = useCallback((scene: IslandScene | null) => {
    sceneRef.current = scene;
    // arriving on a link: start inside that season
    if (scene && awayRef.current) scene.fly(indexOf(awayRef.current), { instant: true });
    if (scene && panelRef.current) scene.rest(true);
  }, []);

  /** Fly in, then let the panel grow out of the placard. */
  const visit = useCallback(
    (next: PanelState, instant = false) => {
      returnFocus.current = next.id;
      window.clearTimeout(cool.current);
      setHot(null);
      setLanding(false);
      goTo(next.id);
      const show = () => {
        if (awayRef.current !== next.id) return;
        setPanel(next);
        setHash(hashFor(next));
        window.setTimeout(() => panelRef.current && sceneRef.current?.rest(true), 1200);
      };
      const scene = sceneRef.current;
      if (scene) scene.fly(indexOf(next.id), { instant, done: show });
      else show();
    },
    [goTo],
  );

  const goHome = useCallback(() => {
    goTo(null);
    sceneRef.current?.fly(-1);
  }, [goTo]);

  // Open what a link points at, on load and whenever the hash changes.
  useEffect(() => {
    const go = (p: PanelState) => visit(panelFromHash(window.location.hash) ?? p, true);
    const sync = () => {
      const p = panelFromHash(window.location.hash);
      if (p) go(p);
      else setCloseSignal((n) => n + 1);
    };
    const first = panelFromHash(window.location.hash);
    if (first) go(first);
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, [visit]);

  // Escape while still in the air turns the camera around.
  useEffect(() => {
    if (!away || panel) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") goHome();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [away, panel, goHome]);

  const origin = useCallback((id: HeroId) => {
    const el = signs.current[indexOf(id)];
    return el && sceneRef.current ? { rect: el.getBoundingClientRect(), tilt: 0 } : null;
  }, []);

  const onLanding = useCallback(() => setLanding(true), []);
  const onClosed = useCallback(() => {
    setLanding(false);
    setPanel(null);
    setHash("");
    goHome();
  }, [goHome]);

  // Back at the whole island, keyboard focus returns to where you left from.
  useEffect(() => {
    if (panel || away || !returnFocus.current) return;
    const i = indexOf(returnFocus.current);
    returnFocus.current = null;
    const link = links.current[i];
    (link?.offsetParent ? link : signs.current[i])?.focus({ preventScroll: true });
    setHot(null);
  }, [panel, away]);

  return (
    <main className={`stage ${away ? "is-away" : ""}`}>
      <div className="stage-ui" inert={!!away}>
        <header className="stage-title">
          <h1 className="forest-title">Nisarg Patel</h1>
          <p className="stage-role">Product manager in AI</p>
          <p className="stage-line">Optimist, lifelong learner, always asking questions.</p>
          <nav className="stage-nav" aria-label="Sections">
            {HEROES.map((h, i) => (
              <button
                key={h.id}
                type="button"
                ref={(el) => {
                  links.current[i] = el;
                }}
                className={`stage-nav-link ${hot === h.id ? "is-hot" : ""}`}
                style={{ "--tone": h.tone } as React.CSSProperties}
                aria-haspopup="dialog"
                onClick={() => visit({ id: h.id })}
                onPointerEnter={() => warm(h.id)}
                onPointerLeave={() => warm(null)}
                onFocus={(e) => e.currentTarget.matches(":focus-visible") && warm(h.id)}
                onBlur={() => warm(null)}
              >
                <SeasonIcon season={h.season} />
                {h.label}
              </button>
            ))}
          </nav>
          <div className="stage-links">
            <ExtLink href={LINKEDIN_URL} className="stage-chip">
              LinkedIn ↗
            </ExtLink>
            <ExtLink href={GITHUB_URL} className="stage-chip">
              GitHub ↗
            </ExtLink>
            <a href={asset(RESUME_PDF)} download="Nisarg_Patel_Resume.pdf" className="stage-chip">
              Resume ↓
            </a>
          </div>
        </header>
      </div>
      {/* the placards: up on hover with a mouse, always up on touch screens, where they are the menu */}
      <div className="signs" inert={!!away}>
        {HEROES.map((h, i) => (
          <button
            key={h.id}
            type="button"
            ref={(el) => {
              signs.current[i] = el;
            }}
            className={`sign ${hot === h.id ? "is-up" : ""} ${away === h.id ? "is-here" : ""} ${panel && !landing ? "is-open" : ""}`}
            style={{ "--tone": h.tone } as React.CSSProperties}
            aria-haspopup="dialog"
            onClick={() => visit({ id: h.id })}
            onPointerEnter={() => warm(h.id)}
            onPointerLeave={() => warm(null)}
          >
            <span className="sign-board">
              <SeasonIcon season={h.season} />
              {h.label}
            </span>
          </button>
        ))}
      </div>
      {/* drawn behind everything, but last in the tab order: its only control is the sound */}
      <IslandCanvas
        onScene={onScene}
        onFrame={onFrame}
        onHover={warmIndex}
        onPick={(i) => visit({ id: HEROES[i].id })}
        active={!away}
        pointing={!!hot}
      />
      {panel && (
        <TreePanel
          state={panel}
          closeSignal={closeSignal}
          origin={origin}
          reducedMotion={reducedMotion}
          onChange={(next) => {
            if (next.id !== away) visit(next, false);
            setPanel(next);
            setHash(hashFor(next));
          }}
          onLanding={onLanding}
          onClosed={onClosed}
          onNavigate={(topic) => setHash(`experience-${topic}`)}
        />
      )}
    </main>
  );
}
