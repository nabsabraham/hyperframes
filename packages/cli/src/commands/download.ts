import { defineCommand } from "../utils/defineCommand.js";
import type { Example } from "./_examples.js";
import { c } from "../ui/colors.js";
import * as clack from "../ui/prompts.js";
import { downloadFootage, FootageDownloadError, type DownloadedFootage } from "../api/download.js";
import { failCommand, failUsage } from "../utils/commandResult.js";
import { failureMessage, jsonFailure } from "../utils/jsonError.js";
import { terminalLines } from "@hyperframes/core";

type Spinner = ReturnType<typeof clack.spinner>;

export const examples: Example[] = [
  [
    "Download a clip into the project, with its length and size checked",
    "hyperframes download 'https://…/segment.mp4' --out assets/moments/moment-03.mp4",
  ],
  [
    "Replace a file that is already there",
    "hyperframes download 'https://…/segment.mp4' --out assets/moments/moment-03.mp4 --force",
  ],
  [
    "For agents",
    "hyperframes download 'https://…/segment.mp4' --out assets/moments/moment-03.mp4 --json",
  ],
];

export default defineCommand({
  meta: {
    name: "download",
    description:
      "Download a video or audio file from a URL into the project and check it with ffprobe",
  },
  args: {
    url: {
      type: "positional",
      description: "http or https URL of the media file (for example a presigned segment URL)",
      required: false,
    },
    out: {
      type: "string",
      description: "Where to save the file, for example assets/moments/moment-03.mp4",
      alias: "o",
    },
    force: {
      type: "boolean",
      description: "Replace the output file if it already exists",
      default: false,
    },
    json: { type: "boolean", description: "Output as JSON", default: false },
  },
  async run({ args }) {
    if (!args.url) {
      console.error(
        c.error("A URL is required, for example: hyperframes download <url> -o <path>."),
      );
      failUsage();
    }
    if (!args.out) {
      console.error(c.error("--out (-o) is required, for example: --out assets/clip.mp4."));
      failUsage();
    }

    const spin = args.json ? null : clack.spinner();
    spin?.start(`Downloading ${args.out}...`);

    try {
      const result = await downloadFootage({ url: args.url, out: args.out, force: args.force });
      reportSaved(result, args.json, spin);
    } catch (err) {
      reportFailed(err, args.json, spin);
      failCommand(1, err);
    }
  },
});

function reportSaved(result: DownloadedFootage, json: boolean, spin: Spinner | null): void {
  if (json) {
    console.log(JSON.stringify({ ok: true, ...result }));
    return;
  }
  spin?.stop(`Saved ${terminalLines(result.path)}`);
  const size = `${(result.bytes / 1_000_000).toFixed(1)} MB`;
  const frame = result.width ? `, ${result.width}×${result.height}` : "";
  const sound = result.hasAudio ? "with audio" : "no audio";
  console.log(`${result.path}: ${result.durationSeconds.toFixed(2)} s, ${size}${frame}, ${sound}`);
}

function reportFailed(err: unknown, json: boolean, spin: Spinner | null): void {
  const message = failureMessage(err);
  if (json) {
    const body =
      err instanceof FootageDownloadError
        ? jsonFailure(err.code, err.message, err.hint)
        : jsonFailure("runtime_error", message);
    console.log(JSON.stringify(body));
    return;
  }
  spin?.stop(c.error(`Download failed: ${terminalLines(message)}`));
  if (err instanceof FootageDownloadError && err.hint)
    console.error(c.dim(terminalLines(err.hint)));
}
