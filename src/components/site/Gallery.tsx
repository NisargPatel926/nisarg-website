"use client";

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { HeroId } from "@/components/forest/heroes";
import type { Hanging, IslandScene } from "@/components/island/scene";
import { PlayIcon } from "./CreativeSection";
import { PIECES, Piece, posterOf, sourceOf } from "./creative";
import SectionTabs from "./SectionTabs";
import { asset } from "./journal";

const titleOf = (p: Piece) => (p.kind === "video" ? p.video.title : p.art.title);
const metaOf = (p: Piece) => (p.kind === "video" ? ["Video", p.video.year] : [p.art.medium, p.art.year]).filter(Boolean).join(" · ");

/** One wall's worth of pieces, as the island needs to know them. */
export const hangings = (pieces: Piece[]): Hanging[] =>
  pieces.map((p) =>
    p.kind === "video"
      ? { title: p.video.title, src: posterOf(p.video), aspect: p.video.aspect ?? 16 / 9, screen: true }
      : { title: p.art.title, src: asset(p.art.src), aspect: p.art.aspect ?? 1.5, screen: false },
  );

function Player({ piece }: { piece: Extract<Piece, { kind: "video" }> }) {
  const v = piece.video;
  const src = sourceOf(v.url);
  if (src.kind === "file") return <video src={src.src} poster={posterOf(v)} controls autoPlay playsInline />;
  const url = {
    youtube: () => `https://www.youtube-nocookie.com/embed/${src.id}?autoplay=1&rel=0`,
    vimeo: () => `https://player.vimeo.com/video/${src.id}?autoplay=1&dnt=1`,
    drive: () => `https://drive.google.com/file/d/${src.id}/preview`,
  }[src.kind]();
  return <iframe src={url} title={v.title} allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowFullScreen />;
}

/**
 * Creative has no panel: the camera stands in front of an open-air gallery beside the cabin, and walks up to
 * whichever piece you pick. The pictures are part of the island. This lays the buttons, the labels and, up
 * close, the full-size picture or the video player exactly over them.
 */
export default function Gallery({
  scene,
  tick,
  closeSignal,
  onChange,
  onClose,
}: {
  scene: IslandScene;
  /** called by the page after every frame the island draws */
  tick: React.RefObject<(() => void) | null>;
  /** bump to close from outside (e.g. the address bar was cleared) */
  closeSignal: number;
  onChange: (id: HeroId) => void;
  onClose: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const spots = useRef<(HTMLButtonElement | null)[]>([]);
  const lens = useRef<HTMLDivElement>(null);
  /** the piece being looked at, or -1 for the whole wall */
  const [at, setAt] = useState(-1);
  const [near, setNear] = useState(false);
  const [wall, setWall] = useState(0);
  const atRef = useRef(at);
  atRef.current = at;
  const size = scene.places;
  const shown = PIECES.slice(wall * size, (wall + 1) * size);
  const walls = Math.ceil(PIECES.length / size);
  const piece = at < 0 ? null : PIECES[at];

  // keep everything over its picture as the island moves
  const place = useCallback(() => {
    const put = (el: HTMLElement | null, k: number) => {
      if (!el) return;
      const r = scene.frame(k);
      el.style.left = `${r.left}px`;
      el.style.top = `${r.top}px`;
      el.style.width = `${r.width}px`;
      el.style.height = `${r.height}px`;
    };
    spots.current.forEach((el, k) => put(el, k));
    if (atRef.current >= 0) put(lens.current, atRef.current % size);
  }, [scene, size]);
  useLayoutEffect(() => {
    tick.current = place;
    place();
    return () => {
      tick.current = null;
    };
  }, [place, tick]);
  useLayoutEffect(place);

  // walk up to a piece, or back; the label is laid out first, so the picture can be fitted above it
  const look = useCallback(() => {
    const k = atRef.current;
    const top = (bar.current?.getBoundingClientRect().bottom ?? 0) + 14;
    const bottom = window.innerHeight - (card.current?.getBoundingClientRect().top ?? window.innerHeight) + 14;
    scene.look(k < 0 ? -1 : k % size, { top, bottom, side: Math.max(8, window.innerWidth * 0.03) }, () => {
      if (atRef.current !== k) return;
      setNear(k >= 0);
      if (k >= 0) scene.rest(true);
    });
  }, [scene, size]);
  const first = useRef(true);
  useLayoutEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    look();
  }, [at, look]);

  // a different-shaped window needs a different distance
  useEffect(() => {
    let wait = 0;
    const onResize = () => {
      window.clearTimeout(wait);
      wait = window.setTimeout(() => atRef.current >= 0 && look(), 180);
    };
    window.addEventListener("resize", onResize);
    return () => {
      window.clearTimeout(wait);
      window.removeEventListener("resize", onResize);
    };
  }, [look]);

  const show = useCallback(
    (k: number) => {
      const next = k < 0 ? -1 : (k + PIECES.length) % PIECES.length;
      if (next === atRef.current) return;
      setNear(false);
      scene.point(-1);
      const w = next < 0 ? wall : Math.floor(next / size);
      if (w !== wall) {
        scene.hang(hangings(PIECES.slice(w * size, (w + 1) * size)));
        setWall(w);
      }
      setAt(next);
    },
    [scene, size, wall],
  );
  const step = useCallback((d: number) => show(atRef.current < 0 ? (d > 0 ? wall * size : wall * size - 1 + PIECES.length) : atRef.current + d), [show, size, wall]);
  const back = useCallback(() => {
    from.current = atRef.current % size;
    show(-1);
  }, [show, size]);
  // stepping back leaves you at the piece you were looking at
  const from = useRef(-1);
  useEffect(() => {
    if (at < 0 && from.current >= 0) spots.current[from.current]?.focus({ preventScroll: true });
  }, [at]);

  useEffect(() => {
    root.current?.focus({ preventScroll: true });
  }, []);
  const signal = useRef(closeSignal);
  useEffect(() => {
    if (closeSignal !== signal.current) onClose();
  }, [closeSignal, onClose]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "Escape") {
        if (atRef.current >= 0) back();
        else onClose();
      } else if (e.key === "ArrowRight") step(1);
      else if (e.key === "ArrowLeft") step(-1);
      else return;
      e.preventDefault();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [back, onClose, step]);

  // drag along the wall; up close, a swipe goes to the next piece
  const drag = useRef<{ id: number; x: number; from: number; moved: boolean } | null>(null);
  const onDown = (e: React.PointerEvent) => {
    if (e.button === 0) drag.current = { id: e.pointerId, x: e.clientX, from: e.clientX, moved: false };
  };
  const onMove = (e: React.PointerEvent) => {
    if (e.pointerType === "mouse" && at < 0) scene.move(e.clientX, e.clientY, Math.hypot(e.movementX, e.movementY));
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    if (!d.moved && Math.abs(e.clientX - d.from) < 8) return;
    d.moved = true;
    if (at < 0) scene.stroll(e.clientX - d.x);
    d.x = e.clientX;
  };
  const onUp = (e: React.PointerEvent) => {
    const d = drag.current;
    // a click arrives right after this: leave the note that it was a drag until then
    window.setTimeout(() => (drag.current = null));
    if (!d?.moved || at < 0 || e.type !== "pointerup") return;
    const far = e.clientX - d.from;
    if (Math.abs(far) > 44) step(far < 0 ? 1 : -1);
  };
  const unlessDragged = (go: () => void) => () => {
    if (!drag.current?.moved) go();
  };

  // keep Tab in here while the gallery is open
  const trap = (e: React.KeyboardEvent) => {
    if (e.key !== "Tab" || !root.current) return;
    const items = Array.from(root.current.querySelectorAll<HTMLElement>("button:not([disabled]), a[href], iframe, video")).filter((el) => el.offsetParent !== null && !el.closest("[inert]"));
    const [a, z] = [items[0], items[items.length - 1]];
    if (e.shiftKey && (document.activeElement === a || document.activeElement === root.current)) {
      e.preventDefault();
      z?.focus();
    } else if (!e.shiftKey && document.activeElement === z) {
      e.preventDefault();
      a?.focus();
    }
  };

  return (
    <div
      ref={root}
      className={`pn-layer gl ${piece ? "is-near" : ""}`}
      data-section="creative"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gl-title"
      tabIndex={-1}
      onKeyDown={trap}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
    >
      <h2 id="gl-title" className="sr-only">
        Creative
      </h2>
      <div className="gl-bar" ref={bar}>
        <SectionTabs active="creative" onChange={onChange} />
        <button type="button" className="pn-close" onClick={onClose} aria-label="Leave the gallery and go back to the island" title="Back to the island">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>

      <div className="gl-wall" inert={!!piece}>
        {shown.map((p, k) => (
          <button
            key={titleOf(p) + k}
            type="button"
            ref={(el) => {
              spots.current[k] = el;
            }}
            className="gl-spot"
            aria-label={`${titleOf(p)}, ${p.kind === "video" ? "video" : "picture"}. Step closer`}
            onClick={unlessDragged(() => show(wall * size + k))}
            onFocus={(e) => e.currentTarget.matches(":focus-visible") && scene.reveal(k)}
            onPointerEnter={() => scene.point(k)}
            onPointerLeave={() => scene.point(-1)}
          >
            {p.kind === "video" && <PlayIcon />}
            <span className="gl-tag">{titleOf(p)}</span>
          </button>
        ))}
      </div>

      {piece && (
        <div key={at} ref={lens} className={`gl-lens ${near ? "is-in" : ""}`}>
          {near &&
            (piece.kind === "video" ? (
              <Player piece={piece} />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={asset(piece.art.src)} alt={piece.art.alt ?? piece.art.title} draggable={false} />
            ))}
        </div>
      )}

      <div className="gl-card" ref={card}>
        {piece ? (
          <>
            <button type="button" className="gl-step" onClick={() => step(-1)} aria-label="Previous piece" title="Previous">
              <svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" shapeRendering="crispEdges" aria-hidden="true">
                <path d="M9 3h2v2H9v2H7v2h2v2h2v2H9v-2H7V9H5V7h2V5h2z" />
              </svg>
            </button>
            <div className="gl-words" aria-live="polite">
              <p className="gl-name">{titleOf(piece)}</p>
              {piece.kind === "video" && piece.video.note && <p className="gl-note">{piece.video.note}</p>}
              {piece.kind === "art" && metaOf(piece) && <p className="gl-note">{metaOf(piece)}</p>}
              <button type="button" className="gl-back" onClick={back}>
                Back to the wall
              </button>
            </div>
            <button type="button" className="gl-step" onClick={() => step(1)} aria-label="Next piece" title="Next">
              <svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" shapeRendering="crispEdges" aria-hidden="true">
                <path d="M5 3h2v2h2v2h2v2H9v2H7v2H5v-2h2V9h2V7H7V5H5z" />
              </svg>
            </button>
          </>
        ) : (
          <div className="gl-words">
            <p className="gl-lead">Videos I&apos;ve made and art I&apos;ve created.</p>
            <p className="gl-note gl-wide">Pick a piece to step closer.</p>
            <p className="gl-note gl-tall">Swipe along the wall, or tap a piece to step closer.</p>
            {walls > 1 && (
              <button type="button" className="gl-back" onClick={() => { const w = (wall + 1) % walls; scene.hang(hangings(PIECES.slice(w * size, (w + 1) * size))); setWall(w); }}>
                Next wall ({wall + 1} of {walls})
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
