import type { CompassHost } from "@hyperframes/studio-server";
import { downloadFootage } from "../api/download.js";
import { loadCompassToken, saveCompassToken } from "../auth/store.js";

/** Compass for Studio, kept in the CLI's credential file. */
export const compassHost: CompassHost = {
  loadToken: () => loadCompassToken(),
  saveToken: (token) => saveCompassToken(token),
  download: (url, out) => downloadFootage({ url, out, force: true }),
};
