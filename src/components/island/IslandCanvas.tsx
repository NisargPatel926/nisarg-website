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
  onFrame,
  onHover,
  onPick,
  active,
  pointing,
}: {
  /** Hands the page the running island. */
  onScene: (scene: IslandScene | null) => void;
  onFrame: () => void;
  /** The season under the cursor, or -1. */
  onHover: (season: number) => void;
  onPick: (season: number) => void;
  /** Whether the whole island is on screen and can be pointed at. */
  active: boolean;
  pointing: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<IslandScene | null>(null);
  const ambienceRef = useRef<ForestAmbience | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "still">("loading");
  const [sound, setSound] = useState(false);
  const [dragging, setDragging] = useState(false);
  const press = useRef<{ x: number; y: number; last: number; moved: boolean } | null>(null);
  const cbs = useRef({ onScene, onFrame });
  cbs.current = { onScene, onFrame };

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
        const model = await loadIsland(asset("/island.bin.gz"), stop.signal);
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

  const onMove = (e: React.PointerEvent) => {
    const scene = sceneRef.current;
    if (!scene) return;
    if (e.pointerType === "mouse") scene.move(e.clientX, e.clientY, Math.hypot(e.movementX, e.movementY));
    if (!active) return;
    const p = press.current;
    if (p) {
      if (!p.moved && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 7) {
        p.moved = true;
        setDragging(true);
        onHover(-1);
        e.currentTarget.setPointerCapture(e.pointerId);
      }
      if (p.moved) scene.drag(e.clientX - p.last);
      p.last = e.clientX;
      return;
    }
    if (e.pointerType === "mouse") onHover(scene.pick(e.clientX, e.clientY));
  };
  const onUp = (e: React.PointerEvent) => {
    const p = press.current;
    press.current = null;
    setDragging(false);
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
        onPointerDown={(e) => {
          if (active && e.button === 0) press.current = { x: e.clientX, y: e.clientY, last: e.clientX, moved: false };
        }}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onPointerLeave={() => {
          if (!press.current?.moved) press.current = null;
          onHover(-1);
        }}
      />
      {state === "still" && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={asset("/island.png")} alt="" className="island-still" />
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
    </>
  );
}

