"use client";

import { useEffect, useRef, useState } from "react";
import { ForestAmbience } from "@/components/forest/ambience";
import { asset } from "@/components/site/journal";
import type { TimeOfDay } from "./ramps";
import type { IslandScene } from "./scene";

/**
 * The island follows the visitor's clock: a warm sky by day, amber in the early evening, stars after dark.
 * Add ?time=day, ?time=golden or ?time=night to the address to see one on purpose.
 */
export function timeOfDay(now = new Date()): TimeOfDay {
  const forced = new URLSearchParams(window.location.search).get("time");
  if (forced === "day" || forced === "golden" || forced === "night") return forced;
  const h = now.getHours() + now.getMinutes() / 60;
  if (h >= 20.5 || h < 5) return "night";
  if (h >= 17) return "golden";
  return "day";
}

export default function IslandCanvas({
  onScene,
  onFail,
  onFrame,
  onHover,
  onPick,
  onReset,
  active,
  pointing,
  moved,
}: {
  /** Hands the page the running island. */
  onScene: (scene: IslandScene | null) => void;
  /** The island can't be drawn here. */
  onFail: () => void;
  onFrame: () => void;
  /** The season under the cursor, or -1. */
  onHover: (season: number) => void;
  onPick: (season: number) => void;
  onReset: () => void;
  /** Whether the whole island is on screen and can be pointed at. */
  active: boolean;
  pointing: boolean;
  /** Whether the view has been changed from the usual one. */
  moved: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<IslandScene | null>(null);
  const ambienceRef = useRef<ForestAmbience | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "still">("loading");
  const [sound, setSound] = useState(false);
  const [dragging, setDragging] = useState(false);
  /** fingers (or the mouse button) currently down, by pointer id */
  const down = useRef(new Map<number, { x: number; y: number }>());
  const press = useRef<{ x: number; y: number; when: number; moved: boolean } | null>(null);
  const cbs = useRef({ onScene, onFail, onFrame });
  cbs.current = { onScene, onFail, onFrame };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const stop = new AbortController();
    let scene: IslandScene | null = null;
    const paint = () => {
      const t = timeOfDay();
      document.documentElement.dataset.time = t;
      scene?.setTimeOfDay(t);
    };
    paint();
    (async () => {
      try {
        const { IslandScene, loadIsland } = await import("./scene");
        const model = await loadIsland(asset("/island.bin.gz"), asset("/clouds.bin.gz"), stop.signal);
        if (stop.signal.aborted) return;
        scene = new IslandScene(canvas, model, {
          reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
          timeOfDay: timeOfDay(),
          onFrame: () => cbs.current.onFrame(),
          onAudio: (wind, rustle) => ambienceRef.current?.update(wind, rustle),
        });
        sceneRef.current = scene;
        cbs.current.onScene(scene);
        scene.start();
        cbs.current.onFrame();
        setState("ready");
      } catch (e) {
        // no WebGL, or the model didn't arrive: show a picture of the island and leave the menu to do the work
        if (!stop.signal.aborted) {
          console.warn("The live island could not start.", e);
          setState("still");
          cbs.current.onFail();
        }
      }
    })();
    // keep up with the clock if the page stays open across dusk
    const clock = window.setInterval(paint, 5 * 60 * 1000);
    return () => {
      stop.abort();
      window.clearInterval(clock);
      cbs.current.onScene(null);
      sceneRef.current = null;
      scene?.destroy();
      ambienceRef.current?.dispose();
      ambienceRef.current = null;
    };
  }, []);

  const toggleSound = async () => {
    if (!ambienceRef.current) ambienceRef.current = new ForestAmbience();
    if (sound) {
      ambienceRef.current.stop();
      setSound(false);
    } else {
      await ambienceRef.current.start();
      setSound(true);
    }
  };

  // the wheel, or two fingers on a trackpad, moves closer and further away
  useEffect(() => {
    if (!active) return;
    const onWheel = (e: WheelEvent) => {
      if (!sceneRef.current) return;
      e.preventDefault();
      const lines = e.deltaMode === 1 ? 16 : 1;
      const step = Math.max(-120, Math.min(120, e.deltaY * lines)) * (e.ctrlKey ? 0.01 : 0.0022);
      sceneRef.current.zoom(Math.exp(step), e.clientX, e.clientY);
    };
    // arrow keys look around, plus and minus zoom
    const onKey = (e: KeyboardEvent) => {
      const scene = sceneRef.current;
      if (!scene || e.ctrlKey || e.metaKey || e.altKey) return;
      const turn = { ArrowLeft: [60, 0], ArrowRight: [-60, 0], ArrowUp: [0, 45], ArrowDown: [0, -45] }[e.key];
      if (turn) scene.drag(turn[0], turn[1]);
      else if (e.key === "+" || e.key === "=") scene.zoom(0.8);
      else if (e.key === "-") scene.zoom(1.25);
      else return;
      e.preventDefault();
    };
    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKey);
    };
  }, [active]);

  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!active || e.button !== 0) return;
    down.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (down.current.size === 1) press.current = { x: e.clientX, y: e.clientY, when: 0, moved: false };
    else if (press.current) press.current.moved = true; // a pinch is never a tap
    sceneRef.current?.hold();
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const scene = sceneRef.current;
    if (!scene) return;
    if (e.pointerType === "mouse") scene.move(e.clientX, e.clientY, Math.hypot(e.movementX, e.movementY));
    if (!active) return;
    const was = down.current.get(e.pointerId);
    const p = press.current;
    if (!was || !p) {
      if (e.pointerType === "mouse") onHover(scene.pick(e.clientX, e.clientY));
      return;
    }
    const now = { x: e.clientX, y: e.clientY };
    if (down.current.size > 1) {
      const other = [...down.current].find(([id]) => id !== e.pointerId)![1];
      const gap = (a: { x: number; y: number }) => Math.max(20, Math.hypot(a.x - other.x, a.y - other.y));
      scene.zoom(gap(was) / gap(now), (now.x + other.x) / 2, (now.y + other.y) / 2);
    } else {
      if (!p.moved && Math.hypot(now.x - p.x, now.y - p.y) <= 7) return;
      if (!p.moved) {
        p.moved = true;
        setDragging(true);
        onHover(-1);
        e.currentTarget.setPointerCapture(e.pointerId);
      }
      scene.drag(now.x - was.x, now.y - was.y);
      p.when = e.timeStamp;
    }
    down.current.set(e.pointerId, now);
  };
  const onUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!down.current.delete(e.pointerId) || down.current.size) return;
    const p = press.current;
    press.current = null;
    setDragging(false);
    sceneRef.current?.release(p ? e.timeStamp - p.when : 999);
    if (!p || p.moved || !active || e.type !== "pointerup") return;
    const s = sceneRef.current?.pick(e.clientX, e.clientY) ?? -1;
    if (s >= 0) onPick(s);
  };

  return (
    <>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className={`island is-${state} ${dragging ? "is-dragging" : pointing ? "is-pointing" : ""}`}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onPointerLeave={(e) => {
          if (!press.current?.moved) onUp(e);
          onHover(-1);
        }}
      />
      {state === "still" && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={asset("/island.webp")} alt="" className="island-still" />
      )}
      <button
        type="button"
        onClick={toggleSound}
        className="forest-sound fixed bottom-4 left-4 z-20"
        aria-pressed={sound}
        aria-label={sound ? "Mute island sounds" : "Play island sounds"}
        title={sound ? "Mute island sounds" : "Play island sounds"}
      >
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z" />
          {sound ? (
            <>
              <path d="M15.5 9a4 4 0 0 1 0 6" />
              <path d="M18 6.5a7.5 7.5 0 0 1 0 11" />
            </>
          ) : (
            <path d="M16 10l4 4M20 10l-4 4" />
          )}
        </svg>
        <span>{sound ? "Sound on" : "Sound off"}</span>
      </button>
      {state === "ready" && active && (
        <div className="look" role="group" aria-label="View of the island">
          {moved ? (
            <button type="button" className="look-reset" onClick={onReset}>
              Reset view
            </button>
          ) : (
            <span className="look-hint">Drag to look around</span>
          )}
          <button type="button" className="look-btn" aria-label="Zoom out" title="Zoom out" onClick={() => sceneRef.current?.zoom(1.4)}>
            <svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true">
              <path d="M3 7h10v2H3z" />
            </svg>
          </button>
          <button type="button" className="look-btn" aria-label="Zoom in" title="Zoom in" onClick={() => sceneRef.current?.zoom(1 / 1.4)}>
            <svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true">
              <path d="M7 3h2v4h4v2H9v4H7V9H3V7h4z" />
            </svg>
          </button>
        </div>
      )}
    </>
  );
}

