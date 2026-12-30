"use client";

import React, { useEffect, useRef } from "react";
import { HEROES, HeroId } from "@/components/forest/heroes";
import MorphIndicator from "@/components/nav/MorphIndicator";
import SeasonIcon from "@/components/nav/SeasonIcon";

/** The four sections, nailed to a plank: at the top of every panel, and over the gallery. */
export default function SectionTabs({ active, onChange }: { active: HeroId; onChange: (id: HeroId) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const tone = HEROES.find((h) => h.id === active)!.tone;

  // on narrow screens, bring the open section's tab into view
  useEffect(() => {
    const tabs = ref.current;
    const tab = tabs?.querySelector<HTMLElement>(`[data-morph-key="${active}"]`);
    if (tabs && tab && tabs.scrollWidth > tabs.clientWidth) {
      tabs.scrollTo({ left: tab.offsetLeft - (tabs.clientWidth - tab.offsetWidth) / 2, behavior: "smooth" });
    }
  }, [active]);

  return (
    <div className="pn-tabs" role="tablist" aria-label="Sections" ref={ref}>
      <MorphIndicator containerRef={ref} activeKey={active} tone={tone} nail />
      {HEROES.map((h) => (
        <button
          key={h.id}
          type="button"
          role="tab"
          aria-selected={h.id === active}
          data-morph-key={h.id}
          className={`forest-nav-btn ${h.id === active ? "is-active" : ""}`}
          style={{ "--tone": h.tone } as React.CSSProperties}
          onClick={() => h.id !== active && onChange(h.id)}
        >
          <SeasonIcon season={h.season} />
          {h.label}
        </button>
      ))}
    </div>
  );
}
