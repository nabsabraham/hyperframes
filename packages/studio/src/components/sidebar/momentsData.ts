export interface CompassMoment {
  id: string;
  title: string;
  date: string;
  text: string;
  documentId: string;
  assetId: string;
  clip: { start: number; end: number };
  shortlist: boolean;
  thumbnail: string | null;
}

export interface CompassMomentsManifest {
  index: string;
  moments: CompassMoment[];
}

export const MOMENTS_PATH = "compass/moments.json";
export const SELECTION_PATH = "compass/selection.json";

/** Reads compass/moments.json. A moment that is missing a required field is left out, not an error. */
export function parseMomentsManifest(text: string): CompassMomentsManifest {
  if (!text.trim()) return { index: "", moments: [] };
  const data: unknown = JSON.parse(text);
  const list = isRecord(data) && Array.isArray(data["moments"]) ? data["moments"] : [];
  return {
    index: isRecord(data) && typeof data["index"] === "string" ? data["index"] : "",
    moments: list.flatMap((value) => {
      const moment = toMoment(value);
      return moment ? [moment] : [];
    }),
  };
}

/** Reads the ids in compass/selection.json, in the order they were saved. */
export function parseSelection(text: string): string[] {
  if (!text.trim()) return [];
  const data: unknown = JSON.parse(text);
  const ids = isRecord(data) ? data["momentIds"] : undefined;
  return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string") : [];
}

export function selectionFile(momentIds: string[]): string {
  return `${JSON.stringify({ version: 1, momentIds }, null, 2)}\n`;
}

/** Where a moment's clip lives in the project once it has been downloaded. */
export function momentClipPath(momentId: string): string {
  return `assets/moments/${momentId}.mp4`;
}

/** The clip's range as m:ss to m:ss, for the row. */
export function formatClipRange(clip: { start: number; end: number }): string {
  return `${formatSeconds(clip.start)}–${formatSeconds(clip.end)}`;
}

function formatSeconds(seconds: number): string {
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

function toMoment(value: unknown): CompassMoment | null {
  if (!isRecord(value)) return null;
  const { id, documentId, assetId } = value;
  const clip = value["clip"];
  if (
    typeof id !== "string" ||
    typeof documentId !== "string" ||
    typeof assetId !== "string" ||
    !isRecord(clip) ||
    typeof clip["start"] !== "number" ||
    typeof clip["end"] !== "number"
  ) {
    return null;
  }
  return {
    id,
    title: text(value["title"]),
    date: text(value["date"]),
    text: text(value["text"]),
    documentId,
    assetId,
    clip: { start: clip["start"], end: clip["end"] },
    shortlist: value["shortlist"] === true,
    thumbnail: typeof value["thumbnail"] === "string" ? value["thumbnail"] : null,
  };
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
