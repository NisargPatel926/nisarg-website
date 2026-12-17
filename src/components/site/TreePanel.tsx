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
const EASE = "cubic-bezier(.2,.8,.22,1)";

const rectFrames = (r: DOMRect, radius: number) => ({
  left: `${r.left}px`,
  top: `${r.top}px`,
  width: `${r.width}px`,
  height: `${r.height}px`,
  borderRadius: `${radius}px`,
});

/**
 * The glass panel that grows out of a tree's tag. A plain glass "ghost" morphs between the tag and
 * the panel's rectangle (animating its real size, so corners stay round), then hands over to the panel.
 */
export default function TreePanel({
  state,
  closeSignal,
  origin,
  reducedMotion,
  onChange,
  onClosed,
  onNavigate,
}: {
  state: PanelState;
  /** bump to close from outside (e.g. the address bar was cleared) */
  closeSignal: number;
  /** where a tree's tag is on screen, to grow from and shrink back into */
  origin: (id: HeroId) => DOMRect | null;
  reducedMotion: boolean;
  onChange: (next: PanelState) => void;
  onClosed: () => void;
  onNavigate: (topic: string) => void;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const scrimRef = useRef<HTMLDivElement>(null);
  const tabsRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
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
    const from = origin(state.id);
    if (reducedMotion || !from) {
      ghost.style.display = "none";
      const a = dialog.animate([{ opacity: 0 }, { opacity: 1 }], { duration: reducedMotion ? 120 : 260 });
      scrim.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260 });
      a.onfinish = () => setPhase("open");
      return;
    }
    const to = dialog.getBoundingClientRect();
    ghost.style.display = "block";
    const g = ghost.animate([{ ...rectFrames(from, 10), opacity: 0.9 }, { ...rectFrames(to, 22), opacity: 1, offset: 0.78 }, { ...rectFrames(to, 22), opacity: 0 }], {
      duration: MORPH_MS + 160,
      easing: EASE,
      fill: "forwards",
    });
    dialog.animate(
      [
        { opacity: 0, transform: "translateY(10px)" },
        { opacity: 0, transform: "translateY(10px)", offset: 0.6 },
        { opacity: 1, transform: "none" },
      ],
      { duration: MORPH_MS + 160, easing: "ease-out" },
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
    const dialog = dialogRef.current;
    const ghost = ghostRef.current;
    const scrim = scrimRef.current;
    if (!dialog || !ghost || !scrim) return onClosed();
    const from = dialog.getBoundingClientRect();
    const to = origin(state.id);
    scrim.animate([{ opacity: 1 }, { opacity: 0 }], { duration: reducedMotion ? 120 : MORPH_MS, easing: "ease-in", fill: "forwards" });
    if (reducedMotion || !to) {
      const a = dialog.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150, fill: "forwards" });
      a.onfinish = onClosed;
      return;
    }
    dialog.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, easing: "ease-in", fill: "forwards" });
    ghost.style.display = "block";
    const g = ghost.animate([{ ...rectFrames(from, 22), opacity: 1 }, { ...rectFrames(to, 10), opacity: 0.85, offset: 0.85 }, { ...rectFrames(to, 10), opacity: 0 }], {
      duration: MORPH_MS,
      easing: EASE,
      fill: "forwards",
    });
    g.onfinish = onClosed;
  }, [onClosed, origin, reducedMotion, state.id]);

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

  const go = (id: HeroId) => onChange({ id });

  return (
    <div className={`pn-layer is-${phase}`}>
      <div ref={scrimRef} className="pn-scrim" onClick={close} aria-hidden="true" />
      <div ref={ghostRef} className="pn-ghost forest-glass" aria-hidden="true" />
      <div
        ref={dialogRef}
        className={`pn-dialog forest-glass ${wide ? "is-wide" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="pn-title"
        tabIndex={-1}
        onKeyDown={trap}
        style={{ "--tone": hero.tone } as React.CSSProperties}
      >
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
                {h.short ? (
                  <>
                    <span className="tab-long">{h.label}</span>
                    <span className="tab-short" aria-hidden="true">
                      {h.short}
                    </span>
                  </>
                ) : (
                  h.label
                )}
              </button>
            ))}
          </div>
          <button type="button" className="pn-close" onClick={close} aria-label="Close and go back to the forest" title="Back to the forest (Esc)">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        <div className="pn-body forest-scroll" ref={bodyRef}>
          {state.id === "about" && <AboutSection onOpen={go} />}
          {state.id === "experience" &&
            (state.text ? (
              <ResumeText onBack={() => onChange({ id: "experience" })} />
            ) : (
              <ExperienceExplorer
                key={state.topic ?? ""}
                initial={state.topic}
                onPlainText={() => onChange({ id: "experience", text: true })}
                onNavigate={onNavigate}
              />
            ))}
          {state.id === "creative" && <CreativeSection />}
          {state.id === "contact" && <ContactSection />}
        </div>
      </div>
    </div>
  );
}
