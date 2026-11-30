import type { Context, Hono } from "hono";
import { join } from "node:path";
import type { CompassHost, StudioApiAdapter } from "../types.js";
import { projectDirMissing } from "../helpers/projectDirMissing.js";
import { folderGone, isProjectRootMissing } from "../helpers/safePath.js";
import {
  CompassError,
  compassCheck,
  mintMomentUrl,
  type MomentSource,
} from "../helpers/compassClient.js";

const MAX_MOMENT_SECONDS = 15;
const MOMENT_ID = /^[A-Za-z0-9_-]{1,64}$/;

interface MomentRequest extends MomentSource {
  momentId: string;
}

export function registerCompassRoutes(api: Hono, adapter: StudioApiAdapter): void {
  api.get("/compass/status", async (c) => {
    const host = adapter.compass;
    if (!host) return compassUnavailable(c);
    const token = await savedToken(host);
    if (!token) return c.json({ state: "none" });
    const failure = await compassCheck(token);
    return c.json({ state: failure ? failure.failure : "connected" });
  });

  api.post("/compass/token", async (c) => {
    const host = adapter.compass;
    if (!host) return compassUnavailable(c);
    const body: unknown = await c.req.json().catch(() => null);
    const value = isRecord(body) ? body["token"] : undefined;
    const token = typeof value === "string" ? value.trim() : "";
    if (!token) return c.json({ error: "token is required" }, 400);
    const failure = await compassCheck(token);
    if (failure) return failureResponse(c, failure);
    await host.saveToken(token);
    return c.json({ state: "connected" });
  });

  api.post("/compass/presigned-url", async (c) => {
    const host = adapter.compass;
    if (!host) return compassUnavailable(c);
    const moment = readMoment(await c.req.json().catch(() => null));
    if (!moment) return invalidMoment(c);
    const token = await savedToken(host);
    if (!token) return notConnected(c);
    try {
      return c.json({ url: await mintMomentUrl(token, moment) });
    } catch (err) {
      return failureResponse(c, err);
    }
  });

  api.post("/projects/:id/compass/moments/download", async (c) => {
    const host = adapter.compass;
    if (!host) return compassUnavailable(c);
    const project = await adapter.resolveProject(c.req.param("id"));
    if (!project) return c.json({ error: "Project not found" }, 404);
    if (folderGone(project.dir)) return projectDirMissing(c);
    const moment = readMoment(await c.req.json().catch(() => null));
    if (!moment) return invalidMoment(c);
    const token = await savedToken(host);
    if (!token) return notConnected(c);
    const path = `assets/moments/${moment.momentId}.mp4`;
    try {
      const url = await mintMomentUrl(token, moment);
      const { bytes, durationSeconds } = await host.download(url, join(project.dir, path));
      return c.json({ path, bytes, durationSeconds });
    } catch (err) {
      if (isProjectRootMissing(err) || folderGone(project.dir)) return projectDirMissing(c);
      return failureResponse(c, err);
    }
  });
}

/** The development fallback lets a dev run skip the paste modal; the saved token always wins. */
async function savedToken(host: CompassHost): Promise<string | null> {
  return (await host.loadToken()) || process.env["COMPASS_BEARER_TOKEN"] || null;
}

function readMoment(body: unknown): MomentRequest | undefined {
  if (!isRecord(body)) return undefined;
  const momentId = body["momentId"];
  const source = readSource(body);
  if (typeof momentId !== "string" || !MOMENT_ID.test(momentId) || !source) return undefined;
  return { ...source, momentId };
}

function readSource(body: Record<string, unknown>): MomentSource | undefined {
  const { indexName, documentId, assetId } = body;
  const startTime = readSeconds(body["startTime"]);
  const endTime = readSeconds(body["endTime"]);
  if (!isText(indexName) || !isText(documentId) || !isText(assetId)) return undefined;
  if (startTime === undefined || endTime === undefined) return undefined;
  if (endTime <= startTime || endTime - startTime > MAX_MOMENT_SECONDS) return undefined;
  return { indexName, documentId, assetId, startTime, endTime };
}

function readSeconds(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : undefined;
}

function failureResponse(c: Context, err: unknown) {
  if (err instanceof CompassError) {
    return c.json(
      { state: err.failure, error: err.message },
      err.failure === "rejected" ? 401 : 502,
    );
  }
  return c.json({ error: err instanceof Error ? err.message : "Compass request failed." }, 502);
}

function compassUnavailable(c: Context) {
  return c.json({ error: "Compass is not available" }, 501);
}

function notConnected(c: Context) {
  return c.json({ state: "none", error: "Connect Compass first." }, 401);
}

function invalidMoment(c: Context) {
  return c.json(
    {
      error: `A moment needs momentId, indexName, documentId, assetId and a range of up to ${MAX_MOMENT_SECONDS} seconds.`,
    },
    400,
  );
}

function isText(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
