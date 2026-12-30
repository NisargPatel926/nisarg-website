'use client';

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import IslandCanvas from "@/components/island/IslandCanvas";
import type { IslandScene } from "@/components/island/scene";
import { HEROES, HeroId } from "@/components/forest/heroes";
import { EXPERIENCE_TOPICS } from "@/components/experience/ExperienceExplorer";
import SeasonIcon from "@/components/nav/SeasonIcon";
import Gallery, { hangings } from "@/components/site/Gallery";
import TreePanel, { PanelState } from "@/components/site/TreePanel";
import { PIECES } from "@/components/site/creative";
import { GITHUB_URL, LINKEDIN_URL } from "@/components/site/content";
import { GitHubIcon, LinkedInIcon, ResumeIcon } from "@/components/site/icons";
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
  // whether the visitor has turned the camera, and whether they've come close enough to fill the screen
  const [view, setView] = useState({ moved: false, zoomed: false });
  const [reducedMotion, setReducedMotion] = useState(false);
  const sceneRef = useRef<IslandScene | null>(null);
  // the running island; "none" where it can't be drawn and the sections stand on their own
  const [scene, setScene] = useState<IslandScene | "none" | null>(null);
  /** keeps the gallery's buttons over its pictures */
  const galleryTick = useRef<(() => void) | null>(null);
  /** where to go once the open panel has folded away */
  const next = useRef<PanelState | null>(null);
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
    // where the placards are always up, seen from low down they would pile onto one another: stack them instead
    const crowd = window.matchMedia("(hover: none), (max-width: 719px), (max-height: 520px)").matches && !awayRef.current;
    const placed: { x: number; y: number; w: number; h: number }[] = [];
    const spots = signs.current.map((el, i) => ({ el, p: scene.sign(i) })).sort((a, b) => a.p.away - b.p.away);
    spots.forEach(({ el, p }) => {
      if (!el) return;
      // nearer placards stand in front; ones off the side of the screen go away
      el.style.zIndex = String(999 - Math.round(p.away));
      el.toggleAttribute("data-off", !p.seen && !awayRef.current);
      const w = el.offsetWidth / 2 + 8;
      const x = Math.min(window.innerWidth - w, Math.max(w, p.x));
      el.style.left = `${Math.round(x)}px`;
      const h = el.offsetHeight + 4;
      const top = h + 4;
      let y = Math.max(top, p.y);
      if (crowd && p.seen) {
        // up out of the way of the nearer ones, or down once there's no room left above
        let way = -1;
        for (let n = 0; n < 12; n++) {
          const o = placed.find((o) => Math.abs(o.x - x) < o.w + w - 12 && y > o.y - o.h && y - h < o.y);
          if (!o) break;
          if (way < 0 && o.y - o.h < top) way = 1;
          y = way < 0 ? o.y - o.h : o.y + h;
        }
        placed.push({ x, y, w, h });
      }
      el.style.top = `${Math.round(y)}px`;
    });
    galleryTick.current?.();
    const v = scene.view();
    setView((was) => (was.moved === v.moved && was.zoomed === v.zoomed ? was : v));
  }, []);

  const onScene = useCallback((scene: IslandScene | null) => {
    sceneRef.current = scene;
    setScene(scene);
    scene?.hang(hangings(PIECES.slice(0, scene.places)));
    // arriving on a link: start inside that season
    if (scene && awayRef.current) scene.fly(indexOf(awayRef.current), { instant: true });
    if (scene && panelRef.current && panelRef.current.id !== "creative") scene.rest(true);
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
        if (next.id !== "creative") window.setTimeout(() => panelRef.current && panelRef.current.id !== "creative" && sceneRef.current?.rest(true), 1200);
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

  const onLanding = useCallback(() => {
    // on the way to the gallery: set off as the panel folds away
    if (next.current) visit(next.current);
    else setLanding(true);
  }, [visit]);
  const onClosed = useCallback(() => {
    if (next.current) {
      const to = next.current;
      next.current = null;
      setPanel(null);
      // nothing folds when motion is reduced, so nothing has set off yet
      if (awayRef.current !== to.id) visit(to);
      return;
    }
    setLanding(false);
    setPanel(null);
    setHash("");
    goHome();
  }, [goHome, visit]);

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
    <main className={`stage ${away ? "is-away" : view.zoomed ? "is-close" : ""}`}>
      <div className="stage-ui" inert={!!away || view.zoomed}>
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
            <a href={LINKEDIN_URL} target="_blank" rel="noopener noreferrer" className="stage-icon" aria-label="LinkedIn" title="LinkedIn">
              <LinkedInIcon />
            </a>
            <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer" className="stage-icon" aria-label="GitHub" title="GitHub">
              <GitHubIcon />
            </a>
            <a href={asset(RESUME_PDF)} download="Nisarg_Patel_Resume.pdf" className="stage-icon" aria-label="Download resume (PDF)" title="Download resume (PDF)">
              <ResumeIcon />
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
        onFail={() => setScene("none")}
        onFrame={onFrame}
        onHover={warmIndex}
        onPick={(i) => visit({ id: HEROES[i].id })}
        onReset={goHome}
        active={!away}
        pointing={!!hot}
        moved={view.moved}
      />
      {panel?.id === "creative" && scene && scene !== "none" && (
        <Gallery
          scene={scene}
          tick={galleryTick}
          closeSignal={closeSignal}
          onChange={(id) => {
            setPanel(null);
            visit({ id });
          }}
          onClose={onClosed}
        />
      )}
      {panel && (panel.id !== "creative" || scene === "none") && (
        <TreePanel
          state={panel}
          closeSignal={closeSignal}
          origin={origin}
          reducedMotion={reducedMotion}
          onChange={(to) => {
            if (to.id === "creative" && scene && scene !== "none") {
              // the gallery isn't a panel: fold this one away and walk over
              next.current = to;
              setCloseSignal((n) => n + 1);
              return;
            }
            if (to.id !== away) visit(to, false);
            setPanel(to);
            setHash(hashFor(to));
          }}
          onLanding={onLanding}
          onClosed={onClosed}
          onNavigate={(topic) => setHash(`experience-${topic}`)}
        />
      )}
    </main>
  );
}
