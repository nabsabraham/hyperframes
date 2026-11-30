import assert from "node:assert/strict";
import { execFile, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import test from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("./thumbnails.mjs", import.meta.url));
const FAKE_TOKEN = "fake-compass-token";
const HAS_FFMPEG = spawnSync("ffmpeg", ["-version"]).status === 0;
const run = promisify(execFile);

function moment(id, shortlist, start) {
  return {
    id,
    documentId: "doc-1",
    assetId: "asset-1",
    range: { start, end: start + 30 },
    clip: { start, end: start + 15 },
    shortlist,
    thumbnail: null,
  };
}

async function withCompass(body, check) {
  const dir = mkdtempSync(join(tmpdir(), "hf-compass-thumbs-"));
  const clip = join(dir, "clip.mp4");
  spawnSync("ffmpeg", [
    "-y",
    "-loglevel",
    "error",
    "-f",
    "lavfi",
    "-i",
    "testsrc=duration=20:size=320x240:rate=25",
    "-pix_fmt",
    "yuv420p",
    clip,
  ]);
  const requests = [];
  const server = createServer((req, res) => {
    if (new URL(req.url, "http://127.0.0.1").pathname === "/clip.mp4") {
      const data = readFileSync(clip);
      const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? "");
      if (!range) {
        res.writeHead(200, { "content-type": "video/mp4", "content-length": data.length });
        res.end(data);
        return;
      }
      const start = Number(range[1]);
      const end = range[2] ? Number(range[2]) : data.length - 1;
      res.writeHead(206, {
        "content-type": "video/mp4",
        "content-range": `bytes ${start}-${end}/${data.length}`,
        "content-length": end - start + 1,
      });
      res.end(data.subarray(start, end + 1));
      return;
    }
    let raw = "";
    req.on("data", (chunk) => (raw += chunk));
    req.on("end", () => {
      requests.push({ url: req.url, auth: req.headers.authorization, body: JSON.parse(raw) });
      const presigned_url = `http://127.0.0.1:${server.address().port}/clip.mp4?sig=fake`;
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          asset_urls: [{ document_id: "doc-1", asset_id: "asset-1", presigned_url }],
        }),
      );
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const project = join(dir, "project");
  mkdirSync(join(project, "compass"), { recursive: true });
  writeFileSync(
    join(project, "compass/moments.json"),
    JSON.stringify({ version: 1, index: "pitch", topic: "", moments: body }),
  );
  try {
    await check({ project, requests, port: server.address().port });
  } finally {
    server.closeAllConnections();
    server.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

test(
  "makes a thumbnail only for a shortlisted moment, with a clip-length request",
  { skip: !HAS_FFMPEG },
  async () => {
    await withCompass(
      [moment("mom_a", true, 10), moment("mom_b", false, 50)],
      async ({ project, requests, port }) => {
        const { stdout, stderr } = await run(process.execPath, [SCRIPT, "--project", project], {
          env: {
            ...process.env,
            COMPASS_BEARER_TOKEN: FAKE_TOKEN,
            COMPASS_API_BASE_URL: `http://127.0.0.1:${port}/api`,
          },
        });
        assert.equal(stderr, "");
        assert.deepEqual(JSON.parse(stdout), { ok: true, made: 1, failed: 0 });
        assert.equal(requests.length, 1);
        assert.equal(requests[0].auth, `Bearer ${FAKE_TOKEN}`);
        assert.deepEqual(requests[0].body.assets[0], {
          document_id: "doc-1",
          asset_id: "asset-1",
          start_time: 10,
          end_time: 25,
        });
        const manifest = JSON.parse(readFileSync(join(project, "compass/moments.json"), "utf8"));
        assert.equal(manifest.moments[0].thumbnail, "compass/thumbs/mom_a.jpg");
        assert.equal(manifest.moments[1].thumbnail, null);
        const jpg = readFileSync(join(project, "compass/thumbs/mom_a.jpg"));
        assert.deepEqual([...jpg.subarray(0, 2)], [0xff, 0xd8]);
        assert.equal(existsSync(join(project, "compass/thumbs/mom_b.jpg")), false);
      },
    );
  },
);

test("refuses to run without COMPASS_BEARER_TOKEN and never calls Compass", async () => {
  await withCompass([moment("mom_a", true, 10)], async ({ project, requests, port }) => {
    const result = await run(process.execPath, [SCRIPT, "--project", project], {
      env: {
        ...process.env,
        COMPASS_BEARER_TOKEN: "",
        COMPASS_API_BASE_URL: `http://127.0.0.1:${port}/api`,
      },
    }).catch((err) => err);
    assert.equal(result.code, 1);
    assert.match(result.stderr, /COMPASS_BEARER_TOKEN is not set/);
    assert.equal(requests.length, 0);
  });
});

test("keeps the token and the presigned URL out of the output", { skip: !HAS_FFMPEG }, async () => {
  await withCompass([moment("mom_a", true, 10)], async ({ project, port }) => {
    const { stdout, stderr } = await run(process.execPath, [SCRIPT, "--project", project], {
      env: {
        ...process.env,
        COMPASS_BEARER_TOKEN: FAKE_TOKEN,
        COMPASS_API_BASE_URL: `http://127.0.0.1:${port}/api`,
      },
    });
    assert.equal(stdout.includes(FAKE_TOKEN) || stderr.includes(FAKE_TOKEN), false);
    assert.equal(stdout.includes("sig=fake") || stderr.includes("sig=fake"), false);
  });
});
