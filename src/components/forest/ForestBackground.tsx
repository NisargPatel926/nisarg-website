"use client";

import { useEffect, useRef, useState } from "react";
import { ForestScene, TimeOfDay } from "./scene";
import { ForestAmbience } from "./ambience";

/**
 * The forest follows the visitor's clock: golden light in the early evening, fireflies after dark.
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

export default function ForestBackground({
  onScene,
  onLayout,
}: {
  /** Hands the page the running forest, so it can light up trees and pin tags to them. */
  onScene?: (scene: ForestScene | null) => void;
  /** The size the forest was laid out for. */
  onLayout?: (W: number, H: number) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ambienceRef = useRef<ForestAmbience | null>(null);
  const [ready, setReady] = useState(false);
  const [sound, setSound] = useState(false);
  const cbs = useRef({ onScene, onLayout });
  cbs.current = { onScene, onLayout };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let scene: ForestScene | null = null;
    // Let the page paint first; generating the forest takes a moment.
    const id = window.setTimeout(() => {
      scene = new ForestScene(canvas, {
        reducedMotion,
        timeOfDay: timeOfDay(),
        onReady: () => setReady(true),
        onAudio: (wind, rustle) => ambienceRef.current?.update(wind, rustle),
        onLayout: (W, H) => cbs.current.onLayout?.(W, H),
      });
      scene.start();
      cbs.current.onScene?.(scene);
    }, 30);
    // keep up with the clock if the page stays open across dusk
    const clock = window.setInterval(() => scene?.setTimeOfDay(timeOfDay()), 5 * 60 * 1000);
    return () => {
      window.clearTimeout(id);
      window.clearInterval(clock);
      cbs.current.onScene?.(null);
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

  return (
    <>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="forest-canvas stage-cam fixed inset-0 h-full w-full pointer-events-none"
        style={{ opacity: ready ? 1 : 0 }}
      />
      <button
        type="button"
        onClick={toggleSound}
        className="forest-sound fixed bottom-4 left-4 z-20"
        aria-pressed={sound}
        aria-label={sound ? "Mute forest sounds" : "Play forest sounds"}
        title={sound ? "Mute forest sounds" : "Play forest sounds"}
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
