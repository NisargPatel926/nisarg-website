import { asset } from "./journal";

/**
 * Creative: videos and art, hung in the open-air gallery beside the cabin. The first video gets the big
 * screen; everything else hangs around it in the order below. Ten pieces fit; any more go on the next wall.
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
  /** Cover image, shown on the big screen from across the lawn (YouTube videos get one automatically). */
  poster?: string;
  /** Width divided by height; 16:9 unless you say otherwise. */
  aspect?: number;
}

export interface CreativeArt {
  title: string;
  src: string;
  year?: string;
  /** e.g. "Watercolor", "Digital", "Ink on paper" */
  medium?: string;
  /** Width divided by height, if the image isn't 3:2. Its frame is cut to match. */
  aspect?: number;
  /** Describes the image for people using screen readers; defaults to the title. */
  alt?: string;
}

export const VIDEOS: CreativeVideo[] = [
  {
    title: "East Asia Vlog",
    url: "https://drive.google.com/file/d/1y8bpl6BBVWwXGXaAW6FDaEnGX0WCn-Jr/view",
    note: "My travels in South Korea, Taiwan, and Hong Kong.",
    poster: "/creative/east-asia-vlog.webp",
    aspect: 1.673,
  },
];

export const ART: CreativeArt[] = [
  { title: "Sleeping cat", src: "/creative/sleeping-cat.webp", aspect: 0.828, medium: "Drawing on canvas", alt: "A striped cat asleep with its chin on one paw" },
  { title: "Under one umbrella", src: "/creative/under-one-umbrella.webp", aspect: 0.631, medium: "Pencil", alt: "A couple seen from behind, arms around each other under an umbrella, reflected in the wet ground" },
  { title: "Man in glasses", src: "/creative/man-in-glasses.webp", aspect: 0.723, medium: "Pencil", alt: "Portrait of a man with swept-up hair, a goatee and tinted glasses" },
  { title: "Itachi", src: "/creative/itachi.webp", aspect: 0.643, medium: "Ink and pencil", alt: "A crow with a red eye in front of a full moon, a crouching ninja's silhouette and half of Itachi's face" },
  { title: "Man with an eyepatch", src: "/creative/eyepatch.webp", aspect: 0.75, medium: "Pencil", alt: "Portrait of a bearded man with an eyepatch, looking over his shoulder" },
  { title: "Rem", src: "/creative/rem.webp", aspect: 1.34, medium: "Pencil", alt: "Rem, with short hair, a flower ribbon and a frilled headband" },
  { title: "Killua", src: "/creative/killua.webp", aspect: 1.369, medium: "Pencil", alt: "Killua, with spiky hair and a high collar, smiling slightly" },
  { title: "Batman", src: "/creative/batman.webp", aspect: 0.713, medium: "Ink", alt: "Batman from the chest up, half in shadow" },
  { title: "Aang", src: "/creative/aang.webp", aspect: 0.782, medium: "Ink", alt: "Aang in black silhouette, his arrow and one eye glowing blue, with streaks of orange" },
];

export type Source = { kind: "youtube"; id: string } | { kind: "vimeo"; id: string } | { kind: "drive"; id: string } | { kind: "file"; src: string };

export function sourceOf(url: string): Source {
  const yt = url.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})/);
  if (yt) return { kind: "youtube", id: yt[1] };
  const vm = url.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (vm) return { kind: "vimeo", id: vm[1] };
  const gd = url.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:.*&)?id=)([\w-]{20,})/);
  if (gd) return { kind: "drive", id: gd[1] };
  return { kind: "file", src: asset(url) };
}

export function posterOf(v: CreativeVideo) {
  const src = sourceOf(v.url);
  return v.poster ? asset(v.poster) : src.kind === "youtube" ? `https://i.ytimg.com/vi/${src.id}/hqdefault.jpg` : undefined;
}

export type Piece = { kind: "video"; video: CreativeVideo } | { kind: "art"; art: CreativeArt };

/** Everything in the gallery, in the order you walk past it. */
export const PIECES: Piece[] = [...VIDEOS.map((video) => ({ kind: "video" as const, video })), ...ART.map((art) => ({ kind: "art" as const, art }))];
