import { studioApiFetch } from "./studioApiFetch";
import { reportCompassRejected } from "../components/compass/compassConnection";
import type { CompassMoment } from "../components/sidebar/momentsData";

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

/** Downloads one moment's clip into the project, at the path `momentClipPath` names. */
export async function downloadMomentClip(
  projectId: string,
  indexName: string,
  moment: CompassMoment,
): Promise<void> {
  const response = await studioApiFetch(
    `/api/projects/${encodeURIComponent(projectId)}/compass/moments/download`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        momentId: moment.id,
        indexName,
        documentId: moment.documentId,
        assetId: moment.assetId,
        startTime: moment.clip.start,
        endTime: moment.clip.end,
      }),
    },
  );
  if (response.ok) return;
  if (response.status === 401) reportCompassRejected();
  const body: unknown = await response.json().catch(() => null);
  const error = isRecord(body) ? body["error"] : undefined;
  throw new Error(typeof error === "string" ? error : "The clip could not be downloaded.");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
