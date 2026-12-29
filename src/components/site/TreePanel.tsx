"use client";

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import ExperienceExplorer from "@/components/experience/ExperienceExplorer";
import MorphIndicator from "@/components/nav/MorphIndicator";
import SeasonIcon from "@/components/nav/SeasonIcon";
import { HEROES, HeroId } from "@/components/forest/heroes";
import { AboutSection, ContactSection, ResumeText } from "./content";
import CreativeSection from "./CreativeSection";

export interface PanelState {
  id: HeroId;
  /** experience project to start on */
  topic?: string;
  /** show the experience as a plain-text resume */
  text?: boolean;
}

const MORPH_MS = 640;
/** How long the board takes to grow or shrink when you switch sections. */
const RESIZE_MS = 520;
const EASE = "cubic-bezier(.2,.8,.22,1)";
/** Soft settle with no overshoot, for resizing between sections. */
const EASE_RESIZE = "cubic-bezier(.32,.72,0,1)";

const rectFrames = (r: DOMRect) => ({
  left: `${r.left}px`,
  top: `${r.top}px`,
  width: `${r.width}px`,
  height: `${r.height}px`,
});

/**
 * The panel that grows out of a season's placard: a sheet of parchment in the placard's wooden frame.
 * An empty "ghost" of the frame morphs between the placard and the panel's rectangle (animating its real
 * size, so the frame never stretches), then hands over to the panel.
 *
 * Switching sections lays the new section out once, at its final size, then lets the board behind it
 * grow or shrink to fit while the new content is revealed with it. Nothing inside reflows mid-animation,
 * which is what keeps it smooth.
 */
export default function TreePanel({
  state,
  closeSignal,
  origin,
  reducedMotion,
  onChange,
  onLanding,
  onClosing,
  onClosed,
  onNavigate,
}: {
  state: PanelState;
  /** bump to close from outside (e.g. the address bar was cleared) */
  closeSignal: number;
  /** where a tree's tag is on screen (and how it's tilted), to grow from and shrink back into */
  origin: (id: HeroId) => { rect: DOMRect; tilt: number } | null;
  reducedMotion: boolean;
  onChange: (next: PanelState) => void;
  /** the closing board has nearly reached the tag: show the tag again so the two cross-fade */
  onLanding: () => void;
  /** the panel has started to close */
  onClosing?: () => void;
  onClosed: () => void;
  onNavigate: (topic: string) => void;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const woodRef = useRef<HTMLDivElement>(null);
  const scrimRef = useRef<HTMLDivElement>(null);
  const tabsRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  /** where the board was just before a section change, including mid-animation */
  const fromRect = useRef<DOMRect | null>(null);
  const settledRect = useRef<DOMRect | null>(null);
  const resizeAnims = useRef<Animation[]>([]);
  const closing = useRef(false);
  const [phase, setPhase] = useState<"opening" | "open" | "closing">("opening");
  const hero = HEROES.find((h) => h.id === state.id)!;
  const wide = state.id === "experience" && !state.text;

  // grow out of the tag
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    const ghost = ghostRef.current;
    const scrim = scrimRef.current;
    if (!dialog || !ghost || !scrim) return;
    dialog.focus({ preventScroll: true });
    const from = origin(state.id)?.rect;
    if (reducedMotion || !from) {
      ghost.style.display = "none";
      const a = dialog.animate([{ opacity: 0 }, { opacity: 1 }], { duration: reducedMotion ? 120 : 260 });
      scrim.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260 });
      a.onfinish = () => setPhase("open");
      return;
    }
    const to = dialog.getBoundingClientRect();
    ghost.style.display = "block";
    // The ghost grows (eased) for the first 78%, then stays put and opaque while the panel fades in
    // on top of it, so nothing behind ever shows through. It's removed once the panel is fully in.
    const g = ghost.animate(
      [
        { ...rectFrames(from), easing: EASE },
        { ...rectFrames(to), offset: 0.78 },
        { ...rectFrames(to) },
      ],
      { duration: MORPH_MS + 160, fill: "forwards" },
    );
    // it leaves the tree as the wooden sign and turns into the page on the way
    woodRef.current?.animate([{ opacity: 1 }, { opacity: 1, offset: 0.04 }, { opacity: 0, offset: 0.28 }, { opacity: 0 }], {
      duration: MORPH_MS + 160,
      fill: "forwards",
    });
    dialog.animate(
      [
        { opacity: 0, transform: "translateY(10px)" },
        { opacity: 0, transform: "translateY(10px)", offset: 0.6, easing: "ease-out" },
        { opacity: 1, transform: "none", offset: 0.97 },
        { opacity: 1, transform: "none" },
      ],
      { duration: MORPH_MS + 160 },
    );
    scrim.animate([{ opacity: 0 }, { opacity: 1 }], { duration: MORPH_MS, easing: "ease-out" });
    g.onfinish = () => {
      ghost.style.display = "none";
      setPhase("open");
    };
    return () => g.cancel();
    // only when the panel first appears
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const close = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    setPhase("closing");
    onClosing?.();
    const dialog = dialogRef.current;
    const ghost = ghostRef.current;
    const scrim = scrimRef.current;
    if (!dialog || !ghost || !scrim) return onClosed();
    for (const a of resizeAnims.current) a.cancel();
    const from = surfaceRef.current?.getBoundingClientRect() ?? dialog.getBoundingClientRect();
    const target = origin(state.id);
    const to = target?.rect;
    scrim.animate([{ opacity: 1 }, { opacity: 0 }], { duration: reducedMotion ? 120 : MORPH_MS, easing: "ease-in", fill: "forwards" });
    if (reducedMotion || !to) {
      const a = dialog.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150, fill: "forwards" });
      a.onfinish = onClosed;
      return;
    }
    dialog.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, easing: "ease-in", fill: "forwards" });
    ghost.style.display = "block";
    // the board lands on the tag at the tag's own tilt, then the tag takes over underneath it
    // eased shrink for the first 80%, then a short linear fade once it sits exactly on the tag
    const total = MORPH_MS + 120;
    const g = ghost.animate(
      [
        { ...rectFrames(from), rotate: "0deg", opacity: 1, easing: EASE },
        { ...rectFrames(to), rotate: `${target.tilt}deg`, opacity: 1, offset: 0.8, easing: "linear" },
        { ...rectFrames(to), rotate: `${target.tilt}deg`, opacity: 0 },
      ],
      { duration: total, fill: "forwards" },
    );
    // and it turns back into wood just before it lands on the sign
    woodRef.current?.animate([{ opacity: 0 }, { opacity: 0, offset: 0.4 }, { opacity: 1, offset: 0.74 }, { opacity: 1 }], {
      duration: total,
      fill: "forwards",
    });
    // the tag starts fading back in just before the board arrives, so the board never blinks out
    const landing = window.setTimeout(onLanding, total * 0.68);
    g.onfinish = () => {
      window.clearTimeout(landing);
      onClosed();
    };
  }, [onClosed, onClosing, onLanding, origin, reducedMotion, state.id]);

  const firstSignal = useRef(closeSignal);
  useEffect(() => {
    if (closeSignal !== firstSignal.current) close();
  }, [closeSignal, close]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [close]);

  // Grow or shrink the board from where it was to the new section's size. Runs before paint.
  const firstLayout = useRef(true);
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    const surface = surfaceRef.current;
    const content = contentRef.current;
    const body = bodyRef.current;
    const from = fromRect.current ?? settledRect.current;
    fromRect.current = null;
    if (firstLayout.current) {
      firstLayout.current = false;
      return;
    }
    if (!dialog || !surface || !content || !body || !from || reducedMotion || closing.current) return;
    for (const a of resizeAnims.current) a.cancel();
    const to = dialog.getBoundingClientRect();
    const dx = from.left - to.left;
    const dy = from.top - to.top;
    const dr = from.right - to.right;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(from.width - to.width) < 1 && Math.abs(from.height - to.height) < 1) {
      resizeAnims.current = [body.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: "ease-out" })];
      return;
    }
    const timing = { duration: RESIZE_MS, easing: EASE_RESIZE };
    // the content's own padding keeps it clear of the wooden frame, so clip to the page inside it
    const f = parseFloat(getComputedStyle(content).paddingLeft);
    const inset = (...sides: number[]) => `inset(${sides.map((s) => `${Math.max(0, s) + f}px`).join(" ")})`;
    resizeAnims.current = [
      surface.animate(
        [
          { left: `${dx}px`, top: `${dy}px`, width: `${from.width}px`, height: `${from.height}px` },
          { left: "0px", top: "0px", width: `${to.width}px`, height: `${to.height}px` },
        ],
        timing,
      ),
      // the new content is revealed exactly as far as the board has grown
      content.animate(
        [{ clipPath: inset(dy, to.right - from.right, to.bottom - from.bottom, dx) }, { clipPath: inset(0, 0, 0, 0) }],
        timing,
      ),
      body.animate(
        [
          { opacity: 0, transform: "translateY(8px)" },
          { opacity: 1, transform: "none" },
        ],
        { duration: 380, delay: 70, easing: "cubic-bezier(.2,.7,.3,1)", fill: "backwards" },
      ),
    ];
    if (closeRef.current) {
      resizeAnims.current.push(closeRef.current.animate([{ transform: `translate(${dr}px, ${dy}px)` }, { transform: "none" }], timing));
    }
  }, [state.id, state.text, reducedMotion]);

  // remember the settled size, for changes that come from outside (the address bar)
  useLayoutEffect(() => {
    settledRect.current = dialogRef.current?.getBoundingClientRect() ?? null;
  });

  // a new section starts at the top, with its tab in view on narrow screens
  useEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 });
    const tabs = tabsRef.current;
    const tab = tabs?.querySelector<HTMLElement>(`[data-morph-key="${state.id}"]`);
    if (tabs && tab && tabs.scrollWidth > tabs.clientWidth) {
      tabs.scrollTo({ left: tab.offsetLeft - (tabs.clientWidth - tab.offsetWidth) / 2, behavior: "smooth" });
    }
  }, [state.id, state.text]);

  // keep Tab inside the panel while it's open
  const trap = (e: React.KeyboardEvent) => {
    if (e.key !== "Tab") return;
    const root = dialogRef.current;
    if (!root) return;
    const items = Array.from(
      root.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input, textarea, select, [tabindex]:not([tabindex="-1"])'),
    ).filter((el) => el.offsetParent !== null);
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === root)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  /** Switch sections, noting where the board is right now so the resize starts from there. */
  const change = (next: PanelState) => {
    fromRect.current = surfaceRef.current?.getBoundingClientRect() ?? null;
    onChange(next);
  };
  const go = (id: HeroId) => change({ id });

  return (
    <div className={`pn-layer is-${phase}`} data-section={state.id}>
      <div ref={scrimRef} className="pn-scrim" onClick={close} aria-hidden="true" />
      <div ref={ghostRef} className="pn-ghost pn-board" aria-hidden="true">
        <div ref={woodRef} className="pn-ghost-wood tree-wood" />
      </div>
      <div
        ref={dialogRef}
        className={`pn-dialog ${wide ? "is-wide" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="pn-title"
        tabIndex={-1}
        onKeyDown={trap}
        style={{ "--tone": hero.tone } as React.CSSProperties}
      >
        <div ref={surfaceRef} className="pn-surface pn-board" aria-hidden="true" />
        <button
          ref={closeRef}
          type="button"
          className="pn-close"
          onClick={close}
          aria-label="Close and go back to the island"
          title="Back to the island (Esc)"
        >
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
        <div ref={contentRef} className="pn-content">
          <div className="pn-head">
            <h2 id="pn-title" className="sr-only">
              {hero.label}
            </h2>
            <div className="pn-tabs" role="tablist" aria-label="Sections" ref={tabsRef}>
              <MorphIndicator containerRef={tabsRef} activeKey={state.id} tone={hero.tone} nail />
              {HEROES.map((h) => (
                <button
                  key={h.id}
                  type="button"
                  role="tab"
                  aria-selected={h.id === state.id}
                  data-morph-key={h.id}
                  className={`forest-nav-btn ${h.id === state.id ? "is-active" : ""}`}
                  style={{ "--tone": h.tone } as React.CSSProperties}
                  onClick={() => go(h.id)}
                >
                  <SeasonIcon season={h.season} />
                  {h.label}
                </button>
              ))}
            </div>
          </div>
          <div className="pn-body forest-scroll" ref={bodyRef}>
            {state.id === "about" && <AboutSection onOpen={go} />}
            {state.id === "experience" &&
              (state.text ? (
                <ResumeText onBack={() => change({ id: "experience" })} />
              ) : (
                <ExperienceExplorer
                  key={state.topic ?? ""}
                  initial={state.topic}
                  onPlainText={() => change({ id: "experience", text: true })}
                  onNavigate={onNavigate}
                />
              ))}
            {state.id === "creative" && <CreativeSection />}
            {state.id === "contact" && <ContactSection />}
          </div>
        </div>
      </div>
    </div>
  );
}
