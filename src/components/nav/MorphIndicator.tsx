"use client";

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

type Phase = "hidden" | "moving" | "landed";

interface Box {
  left: number;
  right: number;
  top: number;
  height: number;
}

/**
 * A highlight that travels between the items of a nav. While it moves it stretches toward its target
 * (leading edge first) and curls into a leaf; when it lands it settles back into a pill and, with
 * `nail`, gets nailed in place with a small swing.
 *
 * Items mark themselves with `data-morph-key`; the container must be `position: relative`.
 */
export default function MorphIndicator({
  containerRef,
  activeKey,
  variant = "pill",
  tone,
  nail = false,
  className = "",
}: {
  containerRef: React.RefObject<HTMLElement | null>;
  activeKey: string | null;
  variant?: "pill" | "underline";
  /** Fill color; changes smoothly while the indicator travels. */
  tone?: string;
  nail?: boolean;
  className?: string;
}) {
  const [box, setBox] = useState<Box | null>(null);
  const [phase, setPhase] = useState<Phase>("hidden");
  const [dir, setDir] = useState<1 | -1>(1);
  const [instant, setInstant] = useState(true);
  const [lands, setLands] = useState(0);
  // On first mount the container's ref isn't attached yet when this runs; try again next frame.
  const [retry, setRetry] = useState(0);
  const prevKey = useRef<string | null>(null);
  const prevLeft = useRef<number | null>(null);

  const measure = useCallback((): Box | null => {
    const c = containerRef.current;
    if (!c || activeKey === null) return null;
    const el = c.querySelector<HTMLElement>(`[data-morph-key="${activeKey}"]`);
    if (!el) return null;
    return {
      left: el.offsetLeft,
      right: c.clientWidth - (el.offsetLeft + el.offsetWidth),
      top: el.offsetTop,
      height: el.offsetHeight,
    };
  }, [containerRef, activeKey]);

  // Move to the active item whenever it changes.
  useLayoutEffect(() => {
    if (!containerRef.current) {
      const raf = requestAnimationFrame(() => setRetry((n) => n + 1));
      return () => cancelAnimationFrame(raf);
    }
    const next = measure();
    const from = prevKey.current;
    prevKey.current = activeKey;
    if (!next) {
      setPhase("hidden");
      prevLeft.current = null;
      return;
    }
    if (from === null || prevLeft.current === null) {
      // Appear in place, then get nailed down.
      setInstant(true);
      setBox(next);
      setPhase("landed");
      setLands((n) => n + 1);
      prevLeft.current = next.left;
      const raf = requestAnimationFrame(() => setInstant(false));
      return () => cancelAnimationFrame(raf);
    }
    if (from === activeKey) {
      setBox(next);
      return;
    }
    setDir(next.left >= prevLeft.current ? 1 : -1);
    prevLeft.current = next.left;
    setInstant(false);
    setBox(next);
    setPhase("moving");
    const t = window.setTimeout(() => {
      setPhase("landed");
      setLands((n) => n + 1);
    }, 500);
    return () => window.clearTimeout(t);
  }, [activeKey, measure, containerRef, retry]);

  // Follow layout changes (fonts loading, wrapping, resizing) without animating. Subscribes once and
  // skips the notification every observer sends on subscribe, which would cancel a move in progress.
  const measureRef = useRef(measure);
  measureRef.current = measure;
  useEffect(() => {
    const c = containerRef.current;
    if (!c) return;
    let first = true;
    const ro = new ResizeObserver(() => {
      if (first) {
        first = false;
        return;
      }
      const next = measureRef.current();
      if (!next) return;
      setInstant(true);
      setBox(next);
      requestAnimationFrame(() => setInstant(false));
    });
    ro.observe(c);
    return () => ro.disconnect();
  }, [containerRef]);

  if (!box) return null;
  const style = {
    left: box.left,
    right: box.right,
    "--morph-r": `${box.height / 2}px`,
    "--morph-tone": tone,
    ...(variant === "pill" ? { top: box.top, height: box.height } : {}),
  } as React.CSSProperties;

  return (
    <span
      aria-hidden="true"
      className={[
        "morph",
        `morph-${variant}`,
        `is-${phase}`,
        dir === 1 ? "to-right" : "to-left",
        instant ? "is-instant" : "",
        nail ? "has-nail" : "",
        className,
      ].join(" ")}
      style={style}
    >
      {nail && phase === "landed" && <span key={lands} className="morph-nail" />}
    </span>
  );
}
