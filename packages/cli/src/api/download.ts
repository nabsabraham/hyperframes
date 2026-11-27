import { execFile } from "node:child_process";
import { createWriteStream, existsSync, mkdirSync, renameSync, rmSync, statSync } from "node:fs";
import { dirname } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { findFFprobe, getFFmpegInstallHint } from "../browser/ffmpeg.js";

const DEFAULT_TIMEOUT_MS = 10 * 60_000;
const PROBE_TIMEOUT_MS = 60_000;

export interface DownloadedFootage {
  path: string;
  bytes: number;
  durationSeconds: number;
  width?: number;
  height?: number;
  hasVideo: boolean;
  hasAudio: boolean;
}

export class FootageDownloadError extends Error {
  readonly code: string;
  readonly hint?: string;

  constructor(code: string, message: string, hint?: string) {
    super(message);
    this.name = "FootageDownloadError";
    this.code = code;
    this.hint = hint;
  }
}

export interface DownloadFootageOptions {
  url: string;
  out: string;
  force?: boolean;
  timeoutMs?: number;
  fetch?: typeof fetch;
  ffprobe?: string;
}

interface ProbeStream {
  codec_type?: string;
  width?: number;
  height?: number;
}

interface ProbeOutput {
  format?: { duration?: string };
  streams?: ProbeStream[];
}

const PRESIGNED_HINT = "Presigned URLs expire. Request a new one and try again.";

function parseHttpUrl(raw: string): string {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new FootageDownloadError("invalid_url", `Not a valid URL: ${raw}`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new FootageDownloadError("invalid_url", "Only http and https URLs can be downloaded.");
  }
  return parsed.href;
}

export function summarizeProbe(output: ProbeOutput): Omit<DownloadedFootage, "path" | "bytes"> {
  const streams = output.streams ?? [];
  const video = streams.find((stream) => stream.codec_type === "video");
  const audio = streams.find((stream) => stream.codec_type === "audio");
  if (!video && !audio) {
    throw new FootageDownloadError(
      "not_media",
      "The download has no video or audio stream.",
      PRESIGNED_HINT,
    );
  }
  const durationSeconds = Number(output.format?.duration ?? 0);
  return {
    durationSeconds: Number.isFinite(durationSeconds) ? durationSeconds : 0,
    width: video?.width,
    height: video?.height,
    hasVideo: video !== undefined,
    hasAudio: audio !== undefined,
  };
}

function probeMedia(file: string, ffprobe: string): Promise<ProbeOutput> {
  return new Promise((resolve, reject) => {
    const args = ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", file];
    execFile(ffprobe, args, { timeout: PROBE_TIMEOUT_MS }, (error, stdout) => {
      if (error) {
        reject(
          new FootageDownloadError(
            "not_media",
            "The download is not a readable media file.",
            PRESIGNED_HINT,
          ),
        );
        return;
      }
      const output: ProbeOutput = JSON.parse(stdout);
      resolve(output);
    });
  });
}

async function fetchToFile(
  url: string,
  file: string,
  fetchImpl: typeof fetch,
  timeoutMs: number,
): Promise<void> {
  const response = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs) }).catch(
    (cause: unknown) => {
      const reason = cause instanceof Error ? cause.message : String(cause);
      throw new FootageDownloadError("download_failed", `Could not reach the URL: ${reason}`);
    },
  );
  if (!response.ok || !response.body) {
    throw new FootageDownloadError(
      "download_failed",
      `The download failed with HTTP ${response.status}.`,
      PRESIGNED_HINT,
    );
  }
  await pipeline(Readable.from(response.body), createWriteStream(file));
}

/**
 * Downloads a media file to `out` and checks it with ffprobe. The file is written to a `.part`
 * sibling first, so a failed or truncated download never leaves a playable-looking file behind.
 */
export async function downloadFootage(options: DownloadFootageOptions): Promise<DownloadedFootage> {
  const url = parseHttpUrl(options.url);
  if (existsSync(options.out) && !options.force) {
    throw new FootageDownloadError(
      "output_exists",
      `${options.out} already exists.`,
      "Pass --force to replace it.",
    );
  }
  const ffprobe = options.ffprobe ?? findFFprobe();
  if (!ffprobe) {
    throw new FootageDownloadError(
      "ffprobe_missing",
      "ffprobe was not found.",
      getFFmpegInstallHint(),
    );
  }

  const part = `${options.out}.part`;
  mkdirSync(dirname(options.out), { recursive: true });
  try {
    await fetchToFile(url, part, options.fetch ?? fetch, options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
    const summary = summarizeProbe(await probeMedia(part, ffprobe));
    const bytes = statSync(part).size;
    renameSync(part, options.out);
    return { path: options.out, bytes, ...summary };
  } finally {
    rmSync(part, { force: true });
  }
}
