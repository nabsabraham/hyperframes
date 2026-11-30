import { describe, expect, it } from "vitest";
import { awaitPendingAsset, trackPendingAsset } from "./pendingAssetTasks";

describe("pending asset tasks", () => {
  it("resolves at once for an asset with no pending work", async () => {
    await expect(awaitPendingAsset("assets/none.mp4")).resolves.toBeUndefined();
  });

  it("waits for a download before a drop of the same asset goes on", async () => {
    const order: string[] = [];
    trackPendingAsset(
      "assets/moments/mom_wait.mp4",
      new Promise<void>((resolve) => setTimeout(() => resolve(), 5)).then(() => {
        order.push("downloaded");
      }),
    );
    await awaitPendingAsset("assets/moments/mom_wait.mp4");
    order.push("dropped");
    expect(order).toEqual(["downloaded", "dropped"]);
  });

  it("rethrows the download's failure to the drop that waits for it", async () => {
    trackPendingAsset(
      "assets/moments/mom_fail.mp4",
      Promise.reject(new Error("The clip could not be downloaded.")),
    );
    await expect(awaitPendingAsset("assets/moments/mom_fail.mp4")).rejects.toThrow(
      "The clip could not be downloaded.",
    );
  });
});
