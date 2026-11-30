import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { buildManifest, clipWindow, keepThumbnails, momentId } from "./moments.mjs";

const hit = { documentId: "doc-1", assetId: "asset-1", start: 68.8, end: 74.1, title: "Demo" };

test("clipWindow keeps a range under 15 seconds", () => {
  assert.deepEqual(clipWindow(68.8, 74.1), { start: 68.8, end: 74.1 });
});

test("clipWindow caps a longer range at 15 seconds from its start", () => {
  assert.deepEqual(clipWindow(10, 40), { start: 10, end: 25 });
});

test("momentId is stable for the same range and differs for another", () => {
  assert.equal(momentId(hit), momentId({ ...hit }));
  assert.notEqual(momentId(hit), momentId({ ...hit, end: 75 }));
  assert.match(momentId(hit), /^mom_[0-9a-f]{12}$/);
});

test("buildManifest keeps the full range and the capped clip", () => {
  const manifest = buildManifest({ index: "pitch", moments: [{ ...hit, start: 10, end: 40 }] });
  const [moment] = manifest.moments;
  assert.deepEqual(moment.range, { start: 10, end: 40 });
  assert.deepEqual(moment.clip, { start: 10, end: 25 });
  assert.equal(moment.shortlist, false);
  assert.equal(moment.thumbnail, null);
});

test("buildManifest keeps one moment per source range", () => {
  const manifest = buildManifest({ index: "pitch", moments: [hit, { ...hit, title: "Again" }] });
  assert.equal(manifest.moments.length, 1);
  assert.equal(manifest.moments[0].title, "Demo");
});

test("buildManifest names the moment that is missing a field", () => {
  assert.throws(
    () => buildManifest({ index: "pitch", moments: [hit, { ...hit, assetId: "" }] }),
    /moments\[1\] needs documentId and assetId/,
  );
  assert.throws(
    () =>
      buildManifest({
        index: "pitch",
        moments: [hit, { ...hit, end: 5 }],
      }),
    /moments\[1\] needs start and end/,
  );
});

test("buildManifest needs an index name and a moments list", () => {
  assert.throws(() => buildManifest({ moments: [] }), /index name and a moments array/);
});

test("keepThumbnails keeps a thumbnail whose file still exists", () => {
  const dir = mkdtempSync(join(tmpdir(), "hf-compass-keep-"));
  try {
    mkdirSync(join(dir, "compass/thumbs"), { recursive: true });
    const manifest = buildManifest({ index: "pitch", moments: [hit] });
    const id = manifest.moments[0].id;
    const thumbnail = `compass/thumbs/${id}.jpg`;
    writeFileSync(join(dir, thumbnail), "jpg");
    const previous = { moments: [{ id, thumbnail }] };
    assert.equal(keepThumbnails(manifest, previous, dir).moments[0].thumbnail, thumbnail);
    assert.equal(
      keepThumbnails(
        buildManifest({ index: "pitch", moments: [hit] }),
        previous,
        join(dir, "missing"),
      ).moments[0].thumbnail,
      null,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
