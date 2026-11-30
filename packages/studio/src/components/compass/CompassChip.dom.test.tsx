// @vitest-environment happy-dom

import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CompassChip } from "./CompassChip";
import {
  closeCompassConnect,
  markCompassDisconnected,
  reportCompassRejected,
} from "./compassConnection";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const FAKE_TOKEN = "fake-compass-token";

let mounted: { root: Root; host: HTMLElement } | null = null;

beforeEach(() => {
  closeCompassConnect();
  markCompassDisconnected();
});

afterEach(() => {
  vi.unstubAllGlobals();
  if (!mounted) return;
  const { root, host } = mounted;
  mounted = null;
  act(() => root.unmount());
  host.remove();
});

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function stubStatus(state: string, save?: () => Response): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    if (String(input) === "/api/compass/token" && save) return save();
    return json({ state });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

async function mount(): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  mounted = { root, host };
  act(() => root.render(<CompassChip />));
  await settle();
  return host;
}

async function settle(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function chipButton(host: HTMLElement): HTMLButtonElement {
  const button = host.querySelector<HTMLButtonElement>("button");
  if (!button) throw new Error("no Compass chip");
  return button;
}

function dot(host: HTMLElement): Element {
  const span = chipButton(host).querySelector('span[aria-hidden="true"]');
  if (!span) throw new Error("no status dot");
  return span;
}

function typeToken(value: string): void {
  const input = document.querySelector<HTMLInputElement>('[role="dialog"] input[type="password"]');
  if (!input) throw new Error("no token field");
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  act(() => {
    setValue?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function submit(): void {
  const button = document.querySelector<HTMLButtonElement>('[role="dialog"] button[type="submit"]');
  if (!button) throw new Error("no Connect button");
  act(() => button.click());
}

describe("CompassChip", () => {
  it("is grey when no token is saved", async () => {
    stubStatus("none");
    const host = await mount();
    expect(chipButton(host).getAttribute("aria-label")).toBe("Compass: not connected");
    expect(dot(host).className).toContain("bg-text-off");
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it("is green when Compass accepts the saved token", async () => {
    stubStatus("connected");
    const host = await mount();
    expect(chipButton(host).getAttribute("aria-label")).toBe("Compass: connected");
    expect(dot(host).className).toContain("bg-accent");
  });

  it("is grey when the saved token was rejected", async () => {
    stubStatus("rejected");
    const host = await mount();
    expect(dot(host).className).toContain("bg-text-off");
  });

  it("opens the paste modal from grey, with the #compass-dev instruction and no links", async () => {
    stubStatus("none");
    const host = await mount();
    act(() => chipButton(host).click());
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
    expect(dialog?.textContent).toContain("Ask for a Compass token in #compass-dev");
    expect(dialog?.querySelector("a")).toBeNull();
    expect(dialog?.querySelector('input[type="password"]')).not.toBeNull();
  });

  it("keeps the modal open and shows Compass's refusal when the token is rejected", async () => {
    stubStatus("none", () =>
      json({ state: "rejected", error: "Compass rejected this token." }, 401),
    );
    const host = await mount();
    act(() => chipButton(host).click());
    typeToken(FAKE_TOKEN);
    submit();
    await settle();
    const alert = document.querySelector('[role="alert"]');
    expect(alert?.textContent).toBe("Compass rejected this token.");
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
    expect(dot(host).className).toContain("bg-text-off");
    expect(document.body.textContent).not.toContain(FAKE_TOKEN);
  });

  it("sends the token once, then closes the modal and turns green when Compass accepts it", async () => {
    const fetchMock = stubStatus("none", () => json({ state: "connected" }));
    const host = await mount();
    act(() => chipButton(host).click());
    typeToken(FAKE_TOKEN);
    submit();
    await settle();
    const saves = fetchMock.mock.calls.filter(([input]) => String(input) === "/api/compass/token");
    expect(saves).toHaveLength(1);
    expect(JSON.parse(String(saves[0]?.[1]?.body))).toEqual({ token: FAKE_TOKEN });
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(dot(host).className).toContain("bg-accent");
  });

  it("reopens the modal and turns grey when a later Compass call is refused", async () => {
    stubStatus("connected");
    const host = await mount();
    act(() => reportCompassRejected());
    await settle();
    expect(dot(host).className).toContain("bg-text-off");
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
  });
});
