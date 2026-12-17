/**
 * Creative Pursuits: videos and art, shown on the autumn tree.
 *
 * To add a video, put an entry in VIDEOS. `url` can be:
 *   - a YouTube link (https://www.youtube.com/watch?v=… or https://youtu.be/…)
 *   - a Vimeo link (https://vimeo.com/…)
 *   - a Google Drive link (https://drive.google.com/file/d/…/view), shared as "Anyone with the link"
 *   - a video file saved in public/creative/ (e.g. "/creative/my-film.mp4")
 *
 * To add a piece of art, save the image in public/creative/ and put an entry in ART
 * with `src: "/creative/<file name>"`.
 *
 * Example entries:
 *   { title: "Night Market", url: "https://youtu.be/XXXXXXXXXXX", year: "2021", note: "A short film about …" }
 *   { title: "Morning Fog", src: "/creative/morning-fog.jpg", year: "2022", medium: "Watercolor" }
 */

export interface CreativeVideo {
  title: string;
  url: string;
  year?: string;
  /** A sentence or two about it. */
  note?: string;
  /** Optional cover image (YouTube videos get one automatically; Drive shows its own). */
  poster?: string;
}

export interface CreativeArt {
  title: string;
  src: string;
  year?: string;
  /** e.g. "Watercolor", "Digital", "Ink on paper" */
  medium?: string;
  /** Describes the image for people using screen readers; defaults to the title. */
  alt?: string;
}

export const VIDEOS: CreativeVideo[] = [
  {
    title: "East Asia Vlog",
    url: "https://drive.google.com/file/d/1y8bpl6BBVWwXGXaAW6FDaEnGX0WCn-Jr/view",
    note: "My travels in South Korea, Taiwan, and Hong Kong.",
  },
];

export const ART: CreativeArt[] = [];
