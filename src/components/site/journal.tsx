import React from "react";

/** Files in /public live under the site's base path (e.g. /nisarg-website on GitHub Pages). */
export const asset = (src: string) => (src.startsWith("/") ? `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}${src}` : src);

export const RESUME_PDF = "/Nisarg_Patel_Resume.pdf";

/** A hairline with a sprig at its center, like the rules between entries in a field journal. */
export function Rule({ className = "" }: { className?: string }) {
  return (
    <div className={`jr-rule ${className}`} aria-hidden="true">
      <svg viewBox="0 0 64 16" width="64" height="16" fill="none" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round">
        <path d="M6 8h52" />
        <path d="M32 8c-3-4-8-5-12-4 3 3 7 4 12 4zM32 8c3-4 8-5 12-4-3 3-7 4-12 4z" fill="currentColor" fillOpacity="0.35" />
        <path d="M24 8c-2 2.5-5.5 3-8 2.5 2-2 5-2.6 8-2.5zM40 8c2 2.5 5.5 3 8 2.5-2-2-5-2.6-8-2.5z" fill="currentColor" fillOpacity="0.25" />
      </svg>
    </div>
  );
}

/** A number pinned up like a specimen label: catalogue number, the figure, and what it measures. */
export function Specimen({ no, value, label }: { no: number; value: string; label: string }) {
  return (
    <figure className="jr-specimen">
      <span className="jr-specimen-no">No. {String(no).padStart(2, "0")}</span>
      <span className="jr-specimen-value">{value}</span>
      <figcaption className="jr-specimen-label">{label}</figcaption>
    </figure>
  );
}

/** Text with **figures** marked out, the way the resume bolds them. */
export function Figures({ text }: { text: string }) {
  const parts = text.split(/\*\*(.+?)\*\*/g);
  return <>{parts.map((p, i) => (i % 2 ? <strong key={i}>{p}</strong> : <React.Fragment key={i}>{p}</React.Fragment>))}</>;
}
