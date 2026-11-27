import { execFileSync } from "node:child_process";
import { createServer, type Server } from "node:http";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { findFFmpeg, findFFprobe } from "../browser/ffmpeg.js";
import { downloadFootage, FootageDownloadError, summarizeProbe } from "./download.js";

const ffmpeg = findFFmpeg();
const ffprobe = findFFprobe();
const work = mkdtempSync(join(tmpdir(), "hf-download-"));
const sample = join(work, "sample.mp4");
let server: Server;
let base = "";

beforeAll(async () => {
  if (ffmpeg) {
    execFileSync(ffmpeg, [
      "-v",
      "error",
      "-y",
      "-f",
      "lavfi",
      "-i",
      "testsrc=size=320x240:rate=30:duration=2",
      "-f",
      "lavfi",
      "-i",
      "sine=f=300:d=2",
      "-shortest",
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      sample,
    ]);
  }
  server = createServer((req, res) => {
    if (req.url === "/clip.mp4") {
      res.writeHead(200, { "Content-Type": "video/mp4" });
      res.end(readFileSync(sample));
    } else if (req.url === "/not-media") {
      res.writeHead(200, { "Content-Type": "text/html" });
      res.end("<html>expired</html>");
    } else {
      res.writeHead(404);
      res.end("gone");
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("test server has no port");
  base = `http://127.0.0.1:${address.port}`;
});

afterAll(() => {
  server?.close();
  rmSync(work, { recursive: true, force: true });
});

describe("summarizeProbe", () => {
  it("reports video and audio, with the duration and the frame size", () => {
    expect(
      summarizeProbe({
        format: { duration: "2.000000" },
        streams: [{ codec_type: "video", width: 1920, height: 1080 }, { codec_type: "audio" }],
      }),
    ).toEqual({ durationSeconds: 2, width: 1920, height: 1080, hasVideo: true, hasAudio: true });
  });

  it("reports an audio-only file without a frame size", () => {
    expect(
      summarizeProbe({ format: { duration: "5" }, streams: [{ codec_type: "audio" }] }),
    ).toEqual({
      durationSeconds: 5,
      width: undefined,
      height: undefined,
      hasVideo: false,
      hasAudio: true,
    });
  });

  it("rejects a file with no media streams", () => {
    expect(() => summarizeProbe({ format: { duration: "1" }, streams: [] })).toThrow(
      FootageDownloadError,
    );
  });
});

describe("downloadFootage", () => {
  it("rejects a URL that is not http or https", async () => {
    await expect(
      downloadFootage({ url: "file:///etc/passwd", out: join(work, "x.mp4"), ffprobe: "ffprobe" }),
    ).rejects.toMatchObject({ code: "invalid_url" });
  });

  it("refuses to replace an existing file unless force is set", async () => {
    const out = join(work, "exists.mp4");
    writeFileSync(out, "old");
    await expect(
      downloadFootage({ url: `${base}/clip.mp4`, out, ffprobe: "ffprobe" }),
    ).rejects.toMatchObject({ code: "output_exists" });
    expect(existsSync(out)).toBe(true);
  });

  it.skipIf(!ffmpeg || !ffprobe)(
    "downloads a media file and checks its length and streams",
    async () => {
      const out = join(work, "assets", "moment-03.mp4");
      const result = await downloadFootage({ url: `${base}/clip.mp4`, out, ffprobe: ffprobe! });
      expect(result.path).toBe(out);
      expect(result.durationSeconds).toBeCloseTo(2, 0);
      expect(result.hasVideo).toBe(true);
      expect(result.hasAudio).toBe(true);
      expect(result.width).toBe(320);
      expect(result.bytes).toBeGreaterThan(0);
      expect(readdirSync(join(work, "assets"))).toEqual(["moment-03.mp4"]);
    },
  );

  it.skipIf(!ffmpeg || !ffprobe)("replaces the file when force is set", async () => {
    const out = join(work, "replace.mp4");
    writeFileSync(out, "old");
    const result = await downloadFootage({
      url: `${base}/clip.mp4`,
      out,
      force: true,
      ffprobe: ffprobe!,
    });
    expect(result.hasVideo).toBe(true);
  });

  it.skipIf(!ffprobe)("fails on an HTTP error and leaves no file behind", async () => {
    const out = join(work, "missing.mp4");
    await expect(
      downloadFootage({ url: `${base}/expired`, out, ffprobe: ffprobe ?? "ffprobe" }),
    ).rejects.toMatchObject({ code: "download_failed" });
    expect(existsSync(out)).toBe(false);
    expect(existsSync(`${out}.part`)).toBe(false);
  });

  it.skipIf(!ffprobe)(
    "fails on a response that is not media and leaves no file behind",
    async () => {
      const out = join(work, "not-media.mp4");
      await expect(
        downloadFootage({ url: `${base}/not-media`, out, ffprobe: ffprobe ?? "ffprobe" }),
      ).rejects.toMatchObject({ code: "not_media" });
      expect(existsSync(out)).toBe(false);
      expect(existsSync(`${out}.part`)).toBe(false);
    },
  );
});
