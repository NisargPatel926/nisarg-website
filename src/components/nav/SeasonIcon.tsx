import React from "react";

export type Season = "spring" | "summer" | "autumn" | "winter" | "bloom";

/** Small line icons for the seasons the section buttons are themed after. */
export default function SeasonIcon({ season }: { season: Season }) {
  const common = {
    width: 14,
    height: 14,
    viewBox: "0 0 16 16",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.5,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
    className: "season-icon",
  };
  switch (season) {
    case "spring": // a sprout
      return (
        <svg {...common}>
          <path d="M8 14.5V8.5" />
          <path d="M8 8.5C8 5.6 6.2 3.8 2.8 3.8c0 3 2 4.7 5.2 4.7Z" />
          <path d="M8 10c0-2.6 1.7-4.3 5-4.3 0 2.8-1.9 4.3-5 4.3Z" />
        </svg>
      );
    case "summer": // the sun
      return (
        <svg {...common}>
          <circle cx="8" cy="8" r="2.8" />
          <path d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M3.4 12.6l1.1-1.1M11.5 4.5l1.1-1.1" />
        </svg>
      );
    case "autumn": // a falling leaf
      return (
        <svg {...common}>
          <path d="M2.8 13.2C2.8 7 6.6 2.8 13.2 2.8c0 6.4-4.2 10.4-10.4 10.4Z" />
          <path d="M2.8 13.2 9.4 6.6" />
        </svg>
      );
    case "winter": // a snowflake
      return (
        <svg {...common}>
          <path d="M8 1.5v13M2.4 4.75l11.2 6.5M2.4 11.25l11.2-6.5" />
          <path d="M6.4 2.6 8 4.1l1.6-1.5M6.4 13.4 8 11.9l1.6 1.5" />
        </svg>
      );
    case "bloom": // a blossom
      return (
        <svg {...common}>
          {[0, 72, 144, 216, 288].map((a) => (
            <ellipse key={a} cx="8" cy="4.6" rx="2" ry="2.7" transform={`rotate(${a} 8 8)`} />
          ))}
          <circle cx="8" cy="8" r="1" fill="currentColor" stroke="none" />
        </svg>
      );
  }
}
