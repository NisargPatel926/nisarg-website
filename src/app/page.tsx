'use client';

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import ForestBackground from "@/components/forest/ForestBackground";
import type { ForestScene } from "@/components/forest/scene";
import { HEROES, HeroId, heroLayout, isNarrow } from "@/components/forest/heroes";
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

const hashFor = (p: PanelState | null) => (!p ? "" : p.id === "experience" && p.text ? "resume" : p.id);

/** Keeps the address bar pointing at what's on screen, without adding history entries. */
function setHash(hash: string) {
  const url = window.location.pathname + window.location.search + (hash ? `#${hash}` : "");
  window.history.replaceState(null, "", url);
}

export default function Home() {
  const [size, setSize] = useState<{ W: number; H: number } | null>(null);
  const [panel, setPanel] = useState<PanelState | null>(null);
  const [closeSignal, setCloseSignal] = useState(0);
  // the closing glass is landing on its tag: show the tag so the two cross-fade
  const [landing, setLanding] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  // the panel is on its way back into the tree: the camera and the light head home with it
  const [leaving, setLeaving] = useState(false);
  const sceneRef = useRef<ForestScene | null>(null);
  const worldRef = useRef<HTMLDivElement>(null);
  const anchors = useRef<Partial<Record<HeroId, HTMLDivElement | null>>>({});
  const tags = useRef<Partial<Record<HeroId, HTMLButtonElement | null>>>({});
  const returnFocus = useRef<HeroId | null>(null);

  // Lay the tags out for the window until the forest reports the size it was built for.
  useLayoutEffect(() => {
    setReducedMotion(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    setSize((s) => s ?? { W: window.innerWidth, H: window.innerHeight });
  }, []);

  const onLayout = useCallback((W: number, H: number) => setSize({ W, H }), []);
  // the tree you're reading: the camera leans toward it and the forest takes on its season
  const focus = panel && !leaving ? panel.id : null;
  const focusRef = useRef(focus);
  focusRef.current = focus;
  const onScene = useCallback((scene: ForestScene | null) => {
    sceneRef.current = scene;
    scene?.setSeason(focusRef.current);
  }, []);
  useEffect(() => {
    sceneRef.current?.setSeason(focus);
  }, [focus]);

  // Pin the tags to their trunks once both exist.
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || !size) return;
    const map: Partial<Record<HeroId, HTMLElement>> = {};
    for (const h of HEROES) {
      const el = anchors.current[h.id];
      if (el) map[h.id] = el;
    }
    scene.setAnchors(map);
  });

  const open = useCallback((next: PanelState) => {
    setLanding(false);
    setLeaving(false);
    setPanel(next);
    setHash(hashFor(next));
  }, []);

  // Open what a link points at, on load and whenever the hash changes.
  useEffect(() => {
    const sync = () => {
      const p = panelFromHash(window.location.hash);
      if (p) returnFocus.current = p.id;
      if (p) setLanding(false);
      if (p) setLeaving(false);
      if (p) setPanel(p);
      else setCloseSignal((n) => n + 1);
    };
    const first = panelFromHash(window.location.hash);
    if (first) {
      returnFocus.current = first.id;
      // wait a frame so the tags are on screen to grow from
      requestAnimationFrame(() => setPanel(first));
    }
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);

  const origin = useCallback(
    (id: HeroId) => {
      const tag = tags.current[id];
      if (!tag) return null;
      // the tag's size and place without its tilt, plus the tilt, so the glass can land on it exactly
      const r = tag.getBoundingClientRect();
      const w = tag.offsetWidth;
      const h = tag.offsetHeight;
      const tilt = size ? (heroLayout(size.W, size.H).find((p) => p.id === id)?.tilt ?? 0) : 0;
      // where it sits with the camera at rest, wherever the camera is right now
      let cx = r.left + r.width / 2;
      let cy = r.top + r.height / 2;
      const world = worldRef.current;
      if (world) {
        const cs = getComputedStyle(world);
        if (cs.transform && cs.transform !== "none") {
          const [ox, oy] = cs.transformOrigin.split(" ").map(parseFloat);
          const p = new DOMMatrix(cs.transform).inverse().transformPoint(new DOMPoint(cx - ox, cy - oy));
          cx = ox + p.x;
          cy = oy + p.y;
        }
      }
      return { rect: new DOMRect(cx - w / 2, cy - h / 2, w, h), tilt };
    },
    [size],
  );
  const onLanding = useCallback(() => setLanding(true), []);
  const onClosing = useCallback(() => setLeaving(true), []);

  const onClosed = useCallback(() => {
    setLanding(false);
    setLeaving(false);
    setPanel(null);
    setHash("");
  }, []);

  // Back in the forest, keyboard focus returns to the tree you came from.
  useEffect(() => {
    if (panel || !returnFocus.current) return;
    tags.current[returnFocus.current]?.focus({ preventScroll: true });
    returnFocus.current = null;
  }, [panel]);

  const places = size ? heroLayout(size.W, size.H) : [];
  const focusPlace = focus ? places.find((p) => p.id === focus) : undefined;
  const camera = (
    focusPlace
      ? { "--cam-x": `${focusPlace.x}px`, "--cam-y": `${focusPlace.tagY}px`, "--cam-s": isNarrow(size!.W) ? 1.06 : 1.1 }
      : {}
  ) as React.CSSProperties;

  const pick = (id: HeroId) => {
    returnFocus.current = id;
    sceneRef.current?.pick(id);
    open({ id });
  };

  return (
    <main className={`stage ${focus ? "is-focused" : ""}`} style={camera}>
      <ForestBackground onScene={onScene} onLayout={onLayout} />
      <div ref={worldRef} className={`stage-ui stage-cam ${size ? "is-ready" : ""}`} inert={!!panel}>
        <header className="stage-title">
          <h1 className="forest-title">Nisarg Patel</h1>
          <p className="forest-subtitle">
            <span>Optimist · Lifelong Learner ·</span> <span>Always Asking Questions</span>
          </p>
          <p className="stage-hint">
            <span className="stage-hint-mark" aria-hidden="true" />
            Product manager in AI. Pick a tree to look around.
          </p>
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
        <nav className="stage-trees" aria-label="Sections">
          {places.map((p, i) => {
            const h = HEROES[i];
            const isOpen = panel?.id === h.id && !landing;
            return (
              <div
                key={h.id}
                className="tree-anchor"
                ref={(el) => {
                  anchors.current[h.id] = el;
                }}
                style={{ left: p.x, top: p.tagY }}
              >
                {/* the whole trunk is clickable, not just the tag */}
                <div
                  className="tree-hit"
                  aria-hidden="true"
                  style={{ width: p.w * 1.4, top: -size!.H * 0.22, height: size!.H * 0.22 + (size!.H - p.tagY) }}
                  onClick={() => pick(h.id)}
                  onPointerEnter={() => sceneRef.current?.setFocus(h.id)}
                  onPointerLeave={() => sceneRef.current?.setFocus(null)}
                />
                <button
                  type="button"
                  ref={(el) => {
                    tags.current[h.id] = el;
                  }}
                  className={`tree-tag tree-wood ${isOpen ? "is-open" : ""}`}
                  style={{ "--tone": h.tone, "--tilt": `${p.tilt}deg` } as React.CSSProperties}
                  aria-haspopup="dialog"
                  aria-label={h.label}
                  onClick={() => pick(h.id)}
                  onPointerEnter={() => sceneRef.current?.setFocus(h.id)}
                  onPointerLeave={() => sceneRef.current?.setFocus(null)}
                  onFocus={() => sceneRef.current?.setFocus(h.id)}
                  onBlur={() => sceneRef.current?.setFocus(null)}
                >
                  <span className="tree-nail" aria-hidden="true" />
                  <span className="tree-tag-label">
                    <SeasonIcon season={h.season} />
                    {h.label}
                  </span>
                </button>
              </div>
            );
          })}
        </nav>
      </div>
      {panel && (
        <TreePanel
          state={panel}
          closeSignal={closeSignal}
          origin={origin}
          reducedMotion={reducedMotion}
          onChange={(next) => {
            returnFocus.current = next.id;
            open(next);
          }}
          onLanding={onLanding}
          onClosing={onClosing}
          onClosed={onClosed}
          onNavigate={(topic) => setHash(`experience-${topic}`)}
        />
      )}
    </main>
  );
}
