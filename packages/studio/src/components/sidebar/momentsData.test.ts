import { describe, expect, it } from "vitest";
import {
  formatClipRange,
  momentClipPath,
  parseMomentsManifest,
  parseSelection,
  selectionFile,
} from "./momentsData";

const manifest = {
  version: 1,
  index: "pitch",
  topic: "",
  moments: [
    {
      id: "mom_a",
      title: "Demo",
      date: "2026-03-02",
      text: "We shipped it.",
      documentId: "doc-1",
      assetId: "asset-1",
      range: { start: 10, end: 40 },
      clip: { start: 10, end: 25 },
      shortlist: true,
      thumbnail: "compass/thumbs/mom_a.jpg",
    },
  ],
};

describe("parseMomentsManifest", () => {
  it("reads the index and each moment", () => {
    const parsed = parseMomentsManifest(JSON.stringify(manifest));
    expect(parsed.index).toBe("pitch");
    expect(parsed.moments).toEqual([
      {
        id: "mom_a",
        title: "Demo",
        date: "2026-03-02",
        text: "We shipped it.",
        documentId: "doc-1",
        assetId: "asset-1",
        clip: { start: 10, end: 25 },
        shortlist: true,
        thumbnail: "compass/thumbs/mom_a.jpg",
      },
    ]);
  });

  it("leaves out a moment with no id, and fills in optional fields", () => {
    const parsed = parseMomentsManifest(
      JSON.stringify({
        index: "pitch",
        moments: [
          { documentId: "doc-1", assetId: "asset-1", clip: { start: 0, end: 5 } },
          { id: "mom_b", documentId: "doc-1", assetId: "asset-1", clip: { start: 0, end: 5 } },
        ],
      }),
    );
    expect(parsed.moments).toEqual([
      {
        id: "mom_b",
        title: "",
        date: "",
        text: "",
        documentId: "doc-1",
        assetId: "asset-1",
        clip: { start: 0, end: 5 },
        shortlist: false,
        thumbnail: null,
      },
    ]);
  });

  it("is empty for an empty file", () => {
    expect(parseMomentsManifest("  ")).toEqual({ index: "", moments: [] });
  });

  it("throws on invalid JSON", () => {
    expect(() => parseMomentsManifest("{not json")).toThrow();
  });
});

describe("selection", () => {
  it("writes the ids in a versioned file, and reads them back", () => {
    const text = selectionFile(["mom_a", "mom_b"]);
    expect(JSON.parse(text)).toEqual({ version: 1, momentIds: ["mom_a", "mom_b"] });
    expect(parseSelection(text)).toEqual(["mom_a", "mom_b"]);
  });

  it("reads nothing from an empty file or one without momentIds", () => {
    expect(parseSelection("")).toEqual([]);
    expect(parseSelection('{"version":1}')).toEqual([]);
  });
});

describe("formatClipRange", () => {
  it("shows the clip as minutes and seconds", () => {
    expect(formatClipRange({ start: 10, end: 25 })).toBe("0:10–0:25");
    expect(formatClipRange({ start: 68.8, end: 83.8 })).toBe("1:08–1:23");
  });
});

describe("momentClipPath", () => {
  it("names the downloaded clip after its moment, under assets/moments", () => {
    expect(momentClipPath("mom_a")).toBe("assets/moments/mom_a.mp4");
  });
});
