import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("./write-moments.mjs", import.meta.url));
const hit = { documentId: "doc-1", assetId: "asset-1", start: 10, end: 40, title: "Demo" };

function setup() {
  const dir = mkdtempSync(join(tmpdir(), "hf-compass-write-"));
  return { dir, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

function run(args) {
  return spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8" });
}

test("writes compass/moments.json with the capped clip", () => {
  const { dir, cleanup } = setup();
  try {
    const input = join(dir, "candidates.json");
    writeFileSync(input, JSON.stringify({ index: "pitch", topic: "demo", moments: [hit] }));
    const result = run(["--input", input, "--project", dir]);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), {
      ok: true,
      path: "compass/moments.json",
      moments: 1,
      shortlist: 0,
    });
    const manifest = JSON.parse(readFileSync(join(dir, "compass/moments.json"), "utf8"));
    assert.equal(manifest.index, "pitch");
    assert.deepEqual(manifest.moments[0].range, { start: 10, end: 40 });
    assert.deepEqual(manifest.moments[0].clip, { start: 10, end: 25 });
  } finally {
    cleanup();
  }
});

test("exits 2 without --input", () => {
  const result = run([]);
  assert.equal(result.status, 2);
  assert.match(result.stderr, /Usage: write-moments.mjs --input/);
});

test("exits 1 and writes nothing for a candidate without an asset", () => {
  const { dir, cleanup } = setup();
  try {
    const input = join(dir, "candidates.json");
    writeFileSync(input, JSON.stringify({ index: "pitch", moments: [{ ...hit, assetId: "" }] }));
    const result = run(["--input", input, "--project", dir]);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /moments\[0\] needs documentId and assetId/);
    assert.equal(existsSync(join(dir, "compass/moments.json")), false);
  } finally {
    cleanup();
  }
});
