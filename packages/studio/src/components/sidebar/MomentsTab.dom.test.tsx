// @vitest-environment happy-dom

import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { files, writes } = vi.hoisted(() => ({
  files: new Map<string, string>(),
  writes: [] as [string, string][],
}));

vi.mock("../../hooks/useProjectFileWriter", () => ({
  useProjectFileWriter: () => ({
    readOptionalProjectFile: async (path: string) => files.get(path) ?? "",
    writeProjectFile: async (path: string, content: string) => {
      writes.push([path, content]);
    },
  }),
}));

const { MomentsTab } = await import("./MomentsTab");
const { awaitPendingAsset } = await import("../../utils/pendingAssetTasks");

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const manifest = {
  index: "pitch",
  moments: [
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
    {
      id: "mom_b",
      title: "Retro",
      date: "",
      text: "",
      documentId: "doc-1",
      assetId: "asset-1",
      clip: { start: 50, end: 60 },
      shortlist: false,
      thumbnail: null,
    },
  ],
};

let mounted: { root: Root; host: HTMLElement } | null = null;

beforeEach(() => {
  files.clear();
  writes.length = 0;
});

afterEach(() => {
  if (!mounted) return;
  const { root, host } = mounted;
  mounted = null;
  act(() => root.unmount());
  host.remove();
});

async function mount(): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  mounted = { root, host };
  act(() => root.render(<MomentsTab projectId="demo" />));
  await settle();
  return host;
}

async function settle(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function checkbox(host: HTMLElement, title: string): HTMLInputElement {
  const input = host.querySelector<HTMLInputElement>(`input[aria-label="Select ${title}"]`);
  if (!input) throw new Error(`no checkbox for ${title}`);
  return input;
}

describe("MomentsTab", () => {
  it("lists the moments and checks the ones already selected", async () => {
    files.set("compass/moments.json", JSON.stringify(manifest));
    files.set("compass/selection.json", JSON.stringify({ version: 1, momentIds: ["mom_b"] }));
    const host = await mount();
    expect(checkbox(host, "Demo").checked).toBe(false);
    expect(checkbox(host, "Retro").checked).toBe(true);
    expect(host.textContent).toContain("0:10–0:25 · Shortlist");
  });

  it("shows the thumbnail through the project's preview route", async () => {
    files.set("compass/moments.json", JSON.stringify(manifest));
    const host = await mount();
    const img = host.querySelector("img");
    expect(img?.getAttribute("src")).toBe("/api/projects/demo/preview/compass/thumbs/mom_a.jpg");
  });

  it("writes the selection in manifest order when a box is checked", async () => {
    files.set("compass/moments.json", JSON.stringify(manifest));
    files.set("compass/selection.json", JSON.stringify({ version: 1, momentIds: ["mom_b"] }));
    const host = await mount();
    act(() => checkbox(host, "Demo").click());
    await settle();
    expect(writes).toHaveLength(1);
    expect(writes[0]?.[0]).toBe("compass/selection.json");
    expect(JSON.parse(writes[0]?.[1] ?? "")).toEqual({
      version: 1,
      momentIds: ["mom_a", "mom_b"],
    });
  });

  it("starts the clip download and puts the moment on the asset drag path", async () => {
    files.set("compass/moments.json", JSON.stringify(manifest));
    const fetchMock = vi.fn(async () => json({ path: "assets/moments/mom_a.mp4" }));
    vi.stubGlobal("fetch", fetchMock);
    const host = await mount();
    const payload = new Map<string, string>();
    const event = new Event("dragstart", { bubbles: true, cancelable: true });
    Object.defineProperty(event, "dataTransfer", {
      value: {
        effectAllowed: "",
        setData: (type: string, value: string) => payload.set(type, value),
      },
    });
    act(() => checkbox(host, "Demo").closest("li")?.dispatchEvent(event));
    expect(JSON.parse(payload.get("application/x-hyperframes-asset") ?? "")).toEqual({
      path: "assets/moments/mom_a.mp4",
    });
    await settle();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/projects/demo/compass/moments/download");
    expect(JSON.parse(String(init.body))).toMatchObject({ momentId: "mom_a", indexName: "pitch" });
    await expect(awaitPendingAsset("assets/moments/mom_a.mp4")).resolves.toBeUndefined();
    vi.unstubAllGlobals();
  });

  it("says how to get moments when the project has none", async () => {
    const host = await mount();
    expect(host.textContent).toContain("No moments yet");
    expect(host.querySelectorAll("input[type='checkbox']")).toHaveLength(0);
  });
});
