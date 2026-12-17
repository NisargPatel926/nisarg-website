"use client";

import { useState } from "react";
import { ART, CreativeArt, CreativeVideo, VIDEOS } from "./creative";

/** Files in /public live under the site's base path (e.g. /nisarg-website on GitHub Pages). */
const asset = (src: string) => (src.startsWith("/") ? `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}${src}` : src);

type Source =
  | { kind: "youtube"; id: string }
  | { kind: "vimeo"; id: string }
  | { kind: "drive"; id: string }
  | { kind: "file"; src: string };

function sourceOf(url: string): Source {
  const yt = url.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})/);
  if (yt) return { kind: "youtube", id: yt[1] };
  const vm = url.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (vm) return { kind: "vimeo", id: vm[1] };
  const gd = url.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:.*&)?id=)([\w-]{20,})/);
  if (gd) return { kind: "drive", id: gd[1] };
  return { kind: "file", src: asset(url) };
}

function PlayIcon() {
  return (
    <svg viewBox="0 0 48 48" width="48" height="48" aria-hidden="true">
      <circle cx="24" cy="24" r="23" fill="rgba(6,20,16,0.55)" stroke="rgba(255,255,255,0.7)" strokeWidth="1.5" />
      <path d="M19 15.5v17l14-8.5z" fill="#fff6dc" />
    </svg>
  );
}

/** Shows a cover first and only loads the player when asked, so the panel opens quickly. */
function VideoCard({ v }: { v: CreativeVideo }) {
  const [playing, setPlaying] = useState(false);
  const src = sourceOf(v.url);
  const poster = v.poster ? asset(v.poster) : src.kind === "youtube" ? `https://i.ytimg.com/vi/${src.id}/hqdefault.jpg` : undefined;
  return (
    <figure className="cr-video">
      <div className="cr-frame">
        {src.kind === "file" ? (
          <video src={src.src} poster={poster} controls preload="metadata" playsInline />
        ) : src.kind === "drive" ? (
          // Drive's player can't autoplay, so it shows from the start: one click to play, not two.
          <iframe src={`https://drive.google.com/file/d/${src.id}/preview`} title={v.title} allow="autoplay; fullscreen" allowFullScreen loading="lazy" />
        ) : playing ? (
          <iframe
            src={
              src.kind === "youtube"
                ? `https://www.youtube-nocookie.com/embed/${src.id}?autoplay=1&rel=0`
                : `https://player.vimeo.com/video/${src.id}?autoplay=1&dnt=1`
            }
            title={v.title}
            allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
            allowFullScreen
          />
        ) : (
          <button type="button" className="cr-cover" onClick={() => setPlaying(true)} aria-label={`Play ${v.title}`}>
            {poster && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={poster} alt="" loading="lazy" />
            )}
            <PlayIcon />
          </button>
        )}
      </div>
      <figcaption>
        <span className="cr-title">{v.title}</span>
        {v.year && <span className="cr-meta">{v.year}</span>}
        {v.note && <p>{v.note}</p>}
      </figcaption>
    </figure>
  );
}

function ArtPiece({ a }: { a: CreativeArt }) {
  const src = asset(a.src);
  return (
    <figure className="cr-art">
      <a href={src} target="_blank" rel="noopener noreferrer" aria-label={`${a.title}, open full size`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={a.alt ?? a.title} loading="lazy" />
      </a>
      <figcaption>
        <span className="cr-title">{a.title}</span>
        {(a.medium || a.year) && <span className="cr-meta">{[a.medium, a.year].filter(Boolean).join(" · ")}</span>}
      </figcaption>
    </figure>
  );
}

export default function CreativeSection() {
  const empty = !VIDEOS.length && !ART.length;
  return (
    <div className="cr-root">
      <p className="pn-lead pn-lead-sm">Videos I&apos;ve made and art I&apos;ve created.</p>
      {empty && (
        <div className="cr-empty">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 21c-4.5-2-7-5.5-7-10a7 7 0 0 1 14 0c0 4.5-2.5 8-7 10z" />
            <path d="M12 21V9" />
          </svg>
          <p>Still gathering these up. Check back soon.</p>
        </div>
      )}
      {VIDEOS.length > 0 && (
        <section>
          <h3 className="pn-h3">Videos</h3>
          <div className="cr-videos">
            {VIDEOS.map((v) => (
              <VideoCard key={v.url} v={v} />
            ))}
          </div>
        </section>
      )}
      {ART.length > 0 && (
        <section>
          <h3 className="pn-h3">Art</h3>
          <div className="cr-gallery">
            {ART.map((a) => (
              <ArtPiece key={a.src} a={a} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
