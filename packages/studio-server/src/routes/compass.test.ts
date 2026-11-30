// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createStudioApi } from "../createStudioApi";
import type { CompassHost } from "../types";
import { stubAdapter } from "./stubAdapter.test-helpers";

const FAKE_TOKEN = "fake-compass-token";
const PRESIGNED_URL = "https://store.example/clip.mp4?sig=fake";
const MOMENT = {
  momentId: "m1",
  indexName: "idx",
  documentId: "doc",
  assetId: "asset",
  startTime: 10,
  endTime: 20,
};

type Responder = (url: string, init: RequestInit | undefined) => Response | Promise<Response>;

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "hf-compass-route-"));
  vi.stubEnv("COMPASS_BEARER_TOKEN", "");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  rmSync(dir, { recursive: true, force: true });
});

function compassFetch(responder: Responder) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) =>
    responder(String(input), init),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function fakeHost(saved: string | null = FAKE_TOKEN): CompassHost & { tokens: string[] } {
  const host = {
    tokens: [] as string[],
    loadToken: async () => saved,
    saveToken: async (token: string) => {
      host.tokens.push(token);
    },
    download: vi.fn(async (_url: string, out: string) => {
      mkdirSync(dirname(out), { recursive: true });
      writeFileSync(out, "clip");
      return { bytes: 4, durationSeconds: 10 };
    }),
  };
  return host;
}

function createApp(host: CompassHost) {
  return createStudioApi({ ...stubAdapter(dir), compass: host });
}

function post(app: ReturnType<typeof createApp>, path: string, body: unknown, headers = {}) {
  return app.request(`http://localhost${path}`, {
    method: "POST",
    headers: { Host: "localhost", "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

describe("compass status", () => {
  it("reports connected when Compass accepts the saved token", async () => {
    const fetchMock = compassFetch(() => new Response("{}", { status: 200 }));
    const res = await createApp(fakeHost()).request("http://localhost/compass/status");
    expect(await res.json()).toEqual({ state: "connected" });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toMatch(/\/api\/v1\/indexes$/);
    expect(init.headers).toEqual({ Authorization: `Bearer ${FAKE_TOKEN}` });
  });

  it("reports rejected when Compass answers 401", async () => {
    compassFetch(() => new Response("{}", { status: 401 }));
    const res = await createApp(fakeHost()).request("http://localhost/compass/status");
    expect(await res.json()).toEqual({ state: "rejected" });
  });

  it("reports unreachable on a network error", async () => {
    compassFetch(() => {
      throw new TypeError("fetch failed");
    });
    const res = await createApp(fakeHost()).request("http://localhost/compass/status");
    expect(await res.json()).toEqual({ state: "unreachable" });
  });

  it("reports none without calling Compass when no token is saved", async () => {
    const fetchMock = compassFetch(() => new Response("{}", { status: 200 }));
    const res = await createApp(fakeHost(null)).request("http://localhost/compass/status");
    expect(await res.json()).toEqual({ state: "none" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("uses COMPASS_BEARER_TOKEN when no token is saved", async () => {
    vi.stubEnv("COMPASS_BEARER_TOKEN", "fake-env-token");
    compassFetch(() => new Response("{}", { status: 200 }));
    const res = await createApp(fakeHost(null)).request("http://localhost/compass/status");
    expect(await res.json()).toEqual({ state: "connected" });
  });
});

describe("compass token save", () => {
  it("saves a token that Compass accepts", async () => {
    compassFetch(() => new Response("{}", { status: 200 }));
    const host = fakeHost(null);
    const res = await post(createApp(host), "/compass/token", { token: `  ${FAKE_TOKEN}  ` });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ state: "connected" });
    expect(host.tokens).toEqual([FAKE_TOKEN]);
  });

  it("keeps a token that Compass rejects out of the store and the response", async () => {
    compassFetch(() => new Response("{}", { status: 401 }));
    const host = fakeHost(null);
    const res = await post(createApp(host), "/compass/token", { token: FAKE_TOKEN });
    const text = await res.text();
    expect(res.status).toBe(401);
    expect(JSON.parse(text)).toEqual({
      state: "rejected",
      error: "Compass rejected this token.",
    });
    expect(text).not.toContain(FAKE_TOKEN);
    expect(host.tokens).toEqual([]);
  });

  it("saves nothing when Compass cannot be reached", async () => {
    compassFetch(() => {
      throw new TypeError("fetch failed");
    });
    const host = fakeHost(null);
    const res = await post(createApp(host), "/compass/token", { token: FAKE_TOKEN });
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ state: "unreachable", error: "Couldn't reach Compass." });
    expect(host.tokens).toEqual([]);
  });

  it("refuses a token post from another site and checks nothing", async () => {
    const fetchMock = compassFetch(() => new Response("{}", { status: 200 }));
    const host = fakeHost(null);
    const res = await post(
      createApp(host),
      "/compass/token",
      { token: FAKE_TOKEN },
      {
        Origin: "http://evil.example:9999",
      },
    );
    expect(res.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(host.tokens).toEqual([]);
  });

  it("rejects a request without a token", async () => {
    const res = await post(createApp(fakeHost(null)), "/compass/token", {});
    expect(res.status).toBe(400);
  });
});

describe("compass presigned URL", () => {
  it("mints a presigned URL for the moment", async () => {
    const fetchMock = compassFetch(() =>
      json({
        asset_urls: [{ document_id: "doc", asset_id: "asset", presigned_url: PRESIGNED_URL }],
      }),
    );
    const res = await post(createApp(fakeHost()), "/compass/presigned-url", MOMENT);
    expect(await res.json()).toEqual({ url: PRESIGNED_URL });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toMatch(/\/api\/v1\/indexes\/idx\/assets\/_presigned_urls$/);
    expect(JSON.parse(String(init.body))).toEqual({
      assets: [{ document_id: "doc", asset_id: "asset", start_time: 10, end_time: 20 }],
    });
  });

  it("reports rejected when Compass answers 401 while minting", async () => {
    compassFetch(() => new Response("{}", { status: 401 }));
    const res = await post(createApp(fakeHost()), "/compass/presigned-url", MOMENT);
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ state: "rejected", error: "Compass rejected this token." });
  });

  it("rejects a moment longer than 15 seconds without calling Compass", async () => {
    const fetchMock = compassFetch(() => json({}));
    const res = await post(createApp(fakeHost()), "/compass/presigned-url", {
      ...MOMENT,
      endTime: 26,
    });
    expect(res.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("compass moment download", () => {
  it("downloads the moment into assets/moments", async () => {
    compassFetch(() =>
      json({
        asset_urls: [{ document_id: "doc", asset_id: "asset", presigned_url: PRESIGNED_URL }],
      }),
    );
    const host = fakeHost();
    const res = await post(createApp(host), "/projects/demo/compass/moments/download", MOMENT);
    expect(await res.json()).toEqual({
      path: "assets/moments/m1.mp4",
      bytes: 4,
      durationSeconds: 10,
    });
    expect(host.download).toHaveBeenCalledWith(PRESIGNED_URL, join(dir, "assets/moments/m1.mp4"));
  });

  it("reports the reason when the download fails", async () => {
    compassFetch(() =>
      json({
        asset_urls: [{ document_id: "doc", asset_id: "asset", presigned_url: PRESIGNED_URL }],
      }),
    );
    const host = fakeHost();
    host.download = vi.fn(async () => {
      throw new Error("The download failed with HTTP 403.");
    });
    const res = await post(createApp(host), "/projects/demo/compass/moments/download", MOMENT);
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: "The download failed with HTTP 403." });
    expect(existsSync(join(dir, "assets/moments/m1.mp4"))).toBe(false);
  });

  it("refuses a moment id that is not a plain file name", async () => {
    const res = await post(createApp(fakeHost()), "/projects/demo/compass/moments/download", {
      ...MOMENT,
      momentId: "../escape",
    });
    expect(res.status).toBe(400);
  });
});
