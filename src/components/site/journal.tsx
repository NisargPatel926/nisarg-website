import React from "react";

/** Files in /public live under the site's base path (e.g. /nisarg-website on GitHub Pages). */
export const asset = (src: string) => (src.startsWith("/") ? `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}${src}` : src);

export const RESUME_PDF = "/Nisarg_Patel_Resume.pdf";

/** A stitched row of pixels between parts of a page. */
export function Rule({ className = "" }: { className?: string }) {
  return <div className={`jr-rule ${className}`} aria-hidden="true" />;
}

/** A result, large and plain, with what it measures. */
export function Stat({ value, label }: { value: string; label: string }) {
  return (
    <figure className="jr-stat">
      <span className="jr-stat-value">{value}</span>
      <figcaption className="jr-stat-label">{label}</figcaption>
    </figure>
  );
}

/** Small pixel drawings: one character per pixel, with a colour for each character. */
export function PixelArt({ rows, colors, className = "" }: { rows: string[]; colors: Record<string, string>; className?: string }) {
  return (
    <svg viewBox={`0 0 ${rows[0].length} ${rows.length}`} shapeRendering="crispEdges" className={className} aria-hidden="true">
      {rows.flatMap((row, y) => [...row.matchAll(/([^.])\1*/g)].map((m) => <rect key={`${m.index}-${y}`} x={m.index} y={y} width={m[0].length} height={1} fill={colors[m[1]]} />))}
    </svg>
  );
}

/** Text with **figures** marked out, the way the resume bolds them. */
export function Figures({ text }: { text: string }) {
  const parts = text.split(/\*\*(.+?)\*\*/g);
  return <>{parts.map((p, i) => (i % 2 ? <strong key={i}>{p}</strong> : <React.Fragment key={i}>{p}</React.Fragment>))}</>;
}
