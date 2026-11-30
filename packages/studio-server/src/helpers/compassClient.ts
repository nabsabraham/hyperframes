const DEFAULT_API_BASE_URL = "https://compass-stg-compass.tail5566.ts.net/api";
const REQUEST_TIMEOUT_MS = 30_000;

type CompassFailure = "rejected" | "unreachable" | "failed";

export class CompassError extends Error {
  readonly failure: CompassFailure;

  constructor(failure: CompassFailure, message: string) {
    super(message);
    this.name = "CompassError";
    this.failure = failure;
  }
}

export interface MomentSource {
  indexName: string;
  documentId: string;
  assetId: string;
  startTime: number;
  endTime: number;
}

function apiBaseUrl(): string {
  return process.env["COMPASS_API_BASE_URL"] || DEFAULT_API_BASE_URL;
}

async function compassRequest(
  token: string,
  path: string,
  init: { method?: "POST"; body?: unknown } = {},
): Promise<Response> {
  const hasBody = init.body !== undefined;
  const response = await fetch(`${apiBaseUrl()}${path}`, {
    method: init.method ?? "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      ...(hasBody ? { "Content-Type": "application/json" } : {}),
    },
    body: hasBody ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  }).catch(() => {
    throw new CompassError("unreachable", "Couldn't reach Compass.");
  });
  if (!response.ok) {
    await response.body?.cancel();
    if (response.status === 401) throw new CompassError("rejected", "Compass rejected this token.");
    throw new CompassError("unreachable", `Compass returned HTTP ${response.status}.`);
  }
  return response;
}

/** Checks a token with the same read that Studio's status chip relies on. Returns null when Compass accepts it. */
export async function compassCheck(token: string): Promise<CompassError | null> {
  try {
    await (await compassRequest(token, "/v1/indexes")).body?.cancel();
    return null;
  } catch (err) {
    if (err instanceof CompassError) return err;
    throw err;
  }
}

/** Mints a one-hour presigned URL for the clip. Call it again rather than reuse an expired one. */
export async function mintMomentUrl(token: string, source: MomentSource): Promise<string> {
  const response = await compassRequest(
    token,
    `/v1/indexes/${encodeURIComponent(source.indexName)}/assets/_presigned_urls`,
    {
      method: "POST",
      body: {
        assets: [
          {
            document_id: source.documentId,
            asset_id: source.assetId,
            start_time: source.startTime,
            end_time: source.endTime,
          },
        ],
      },
    },
  );
  const url = presignedUrlFrom(await response.json());
  if (!url) throw new CompassError("failed", "Compass sent no presigned URL.");
  return url;
}

function presignedUrlFrom(body: unknown): string | undefined {
  const urls = isRecord(body) ? body["asset_urls"] : undefined;
  const first: unknown = Array.isArray(urls) ? urls[0] : undefined;
  const url = isRecord(first) ? first["presigned_url"] : undefined;
  return typeof url === "string" && url.length > 0 ? url : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
