import { studioApiFetch } from "./studioApiFetch";

export type CompassState = "connected" | "rejected" | "unreachable" | "none";

const STATES: readonly CompassState[] = ["connected", "rejected", "unreachable", "none"];

export async function fetchCompassStatus(): Promise<CompassState> {
  const response = await studioApiFetch("/api/compass/status").catch(() => null);
  if (!response) return "unreachable";
  const body: unknown = await response.json().catch(() => null);
  const state = isRecord(body) ? body["state"] : undefined;
  return STATES.find((candidate) => candidate === state) ?? "unreachable";
}

export type SaveCompassTokenResult = { ok: true } | { ok: false; error: string };

/** Sends the pasted token once. The server's error text never contains the token. */
export async function saveCompassToken(token: string): Promise<SaveCompassTokenResult> {
  const response = await studioApiFetch("/api/compass/token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token }),
  }).catch(() => null);
  if (response?.ok) return { ok: true };
  const body: unknown = await response?.json().catch(() => null);
  const error = isRecord(body) ? body["error"] : undefined;
  return { ok: false, error: typeof error === "string" ? error : "Couldn't reach Studio." };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
