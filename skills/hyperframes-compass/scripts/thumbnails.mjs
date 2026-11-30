#!/usr/bin/env node
// Grabs one frame for each shortlisted moment and records it in compass/moments.json.
// Needs COMPASS_BEARER_TOKEN in the environment. The token and the presigned URLs are never printed.
// Usage: node thumbnails.mjs [--project <dir>]
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { MANIFEST_PATH, THUMBNAIL_DIR } from "./lib/moments.mjs";

const DEFAULT_API_BASE_URL = "https://compass-stg-compass.tail5566.ts.net/api";

function argValue(argv, name) {
  const at = argv.indexOf(name);
  return at === -1 ? undefined : argv[at + 1];
}

async function mintClipUrl(moment, index, token, apiBase) {
  const request = {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      assets: [
        {
          document_id: moment.documentId,
          asset_id: moment.assetId,
          start_time: moment.clip.start,
          end_time: moment.clip.end,
        },
      ],
    }),
  };
  const path = `${apiBase}/v1/indexes/${encodeURIComponent(index)}/assets/_presigned_urls`;
  const response = await fetch(path, request).catch(() => {
    throw new Error("Couldn't reach Compass.");
  });
  if (!response.ok) throw new Error(`Compass returned HTTP ${response.status} for the clip.`);
  const body = await response.json();
  const url = body?.asset_urls?.[0]?.presigned_url;
  if (typeof url !== "string") throw new Error("Compass sent no presigned URL for the clip.");
  return url;
}

function grabFrame(url, seconds, out) {
  const args = [
    "-nostdin",
    "-hide_banner",
    "-loglevel",
    "error",
    "-y",
    "-ss",
    String(seconds),
    "-i",
    url,
    "-frames:v",
    "1",
    "-vf",
    "scale=480:-2",
    out,
  ];
  const result = spawnSync("ffmpeg", args, { encoding: "utf8" });
  if (result.error) throw new Error("ffmpeg is not installed, so no thumbnail can be made.");
  if (result.status !== 0) throw new Error("ffmpeg could not read the clip.");
}

async function thumbnailFor(moment, index, token, apiBase, projectDir) {
  const url = await mintClipUrl(moment, index, token, apiBase);
  const relative = `${THUMBNAIL_DIR}/${moment.id}.jpg`;
  const out = join(projectDir, relative);
  mkdirSync(dirname(out), { recursive: true });
  grabFrame(url, Math.min(1, (moment.clip.end - moment.clip.start) / 2), out);
  return relative;
}

async function main(argv) {
  const projectDir = resolve(argValue(argv, "--project") ?? process.cwd());
  const manifestPath = join(projectDir, MANIFEST_PATH);
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  const token = process.env["COMPASS_BEARER_TOKEN"];
  if (!token)
    throw new Error("COMPASS_BEARER_TOKEN is not set, so the shortlist can't be fetched.");
  const apiBase = process.env["COMPASS_API_BASE_URL"] || DEFAULT_API_BASE_URL;

  const pending = manifest.moments.filter((moment) => moment.shortlist && !moment.thumbnail);
  let failed = 0;
  for (const moment of pending) {
    try {
      moment.thumbnail = await thumbnailFor(moment, manifest.index, token, apiBase, projectDir);
    } catch (err) {
      failed += 1;
      process.stderr.write(`Thumbnail failed for ${moment.id}: ${err.message}\n`);
    }
  }
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  process.stdout.write(
    `${JSON.stringify({ ok: failed === 0, made: pending.length - failed, failed })}\n`,
  );
  return failed === 0 ? 0 : 1;
}

try {
  process.exitCode = await main(process.argv.slice(2));
} catch (err) {
  process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
  process.exitCode = 1;
}
