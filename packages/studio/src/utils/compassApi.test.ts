import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const reportCompassRejected = vi.hoisted(() => vi.fn());
vi.mock("../components/compass/compassConnection", () => ({ reportCompassRejected }));

const { downloadMomentClip, fetchCompassStatus } = await import("./compassApi");

const moment = {
  id: "mom_a",
  title: "Demo",
  date: "",
  text: "",
  documentId: "doc-1",
  assetId: "asset-1",
  clip: { start: 10, end: 25 },
  shortlist: false,
  thumbnail: null,
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("downloadMomentClip", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    reportCompassRejected.mockClear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("posts the moment's source and clip window to the project's download route", async () => {
    fetchMock.mockResolvedValue(json({ path: "assets/moments/mom_a.mp4" }));
    await downloadMomentClip("demo", "pitch", moment);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/projects/demo/compass/moments/download");
    expect(JSON.parse(String(init.body))).toEqual({
      momentId: "mom_a",
      indexName: "pitch",
      documentId: "doc-1",
      assetId: "asset-1",
      startTime: 10,
      endTime: 25,
    });
    expect(reportCompassRejected).not.toHaveBeenCalled();
  });

  it("reopens the connect modal when Compass refuses the token", async () => {
    fetchMock.mockResolvedValue(
      json({ state: "rejected", error: "Compass rejected this token." }, 401),
    );
    await expect(downloadMomentClip("demo", "pitch", moment)).rejects.toThrow(
      "Compass rejected this token.",
    );
    expect(reportCompassRejected).toHaveBeenCalledTimes(1);
  });

  it("reports the server's reason when the download fails", async () => {
    fetchMock.mockResolvedValue(json({ error: "The download failed with HTTP 403." }, 502));
    await expect(downloadMomentClip("demo", "pitch", moment)).rejects.toThrow(
      "The download failed with HTTP 403.",
    );
    expect(reportCompassRejected).not.toHaveBeenCalled();
  });
});

describe("fetchCompassStatus", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("reads the state the server reports", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json({ state: "connected" })));
    expect(await fetchCompassStatus()).toBe("connected");
  });

  it("treats a failed status call as unreachable", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));
    expect(await fetchCompassStatus()).toBe("unreachable");
  });
});
