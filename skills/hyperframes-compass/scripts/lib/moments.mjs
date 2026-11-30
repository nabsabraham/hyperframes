import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { join } from "node:path";

export const CLIP_SECONDS = 15;
export const MANIFEST_PATH = "compass/moments.json";
export const SELECTION_PATH = "compass/selection.json";
export const THUMBNAIL_DIR = "compass/thumbs";

/** The clip that gets downloaded and used: the hit's range, capped at 15 seconds from its start. */
export function clipWindow(start, end) {
  return { start, end: Math.min(end, start + CLIP_SECONDS) };
}

/** The same source range always gets the same id, so a second phase 1 run keeps selections valid. */
export function momentId({ documentId, assetId, start, end }) {
  const digest = createHash("sha1")
    .update(`${documentId}|${assetId}|${start}|${end}`)
    .digest("hex");
  return `mom_${digest.slice(0, 12)}`;
}

/** Validates the candidates the agent found, and returns the manifest the Moments tab reads. */
export function buildManifest(candidates) {
  if (!isText(candidates.index) || !Array.isArray(candidates.moments)) {
    throw new Error("The candidates need an index name and a moments array.");
  }
  const moments = new Map();
  candidates.moments.forEach((candidate, i) => {
    const moment = toMoment(candidate, i);
    if (!moments.has(moment.id)) moments.set(moment.id, moment);
  });
  return {
    version: 1,
    index: candidates.index,
    topic: optionalText(candidates.topic),
    moments: [...moments.values()],
  };
}

/** Keeps a thumbnail from an earlier run for the same moment, while its file still exists. */
export function keepThumbnails(manifest, previous, projectDir) {
  if (!previous) return manifest;
  const kept = new Map(
    previous.moments
      .filter((moment) => moment.thumbnail && existsSync(join(projectDir, moment.thumbnail)))
      .map((moment) => [moment.id, moment.thumbnail]),
  );
  for (const moment of manifest.moments) {
    moment.thumbnail = kept.get(moment.id) ?? null;
  }
  return manifest;
}

function toMoment(candidate, i) {
  const where = `moments[${i}]`;
  if (!isText(candidate.documentId) || !isText(candidate.assetId)) {
    throw new Error(`${where} needs documentId and assetId.`);
  }
  if (
    !isSeconds(candidate.start) ||
    !isSeconds(candidate.end) ||
    candidate.end <= candidate.start
  ) {
    throw new Error(`${where} needs start and end in seconds, with end after start.`);
  }
  const { documentId, assetId, start, end } = candidate;
  return {
    id: momentId({ documentId, assetId, start, end }),
    title: optionalText(candidate.title),
    date: optionalText(candidate.date),
    text: optionalText(candidate.text),
    documentId,
    assetId,
    range: { start, end },
    clip: clipWindow(start, end),
    shortlist: candidate.shortlist === true,
    thumbnail: null,
  };
}

function isText(value) {
  return typeof value === "string" && value.length > 0;
}

function isSeconds(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function optionalText(value) {
  return typeof value === "string" ? value : "";
}
