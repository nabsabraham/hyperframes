const pending = new Map<string, Promise<void>>();

/** Records the work that must finish before a drop of this asset can insert it. */
export function trackPendingAsset(path: string, task: Promise<void>): void {
  task.catch(() => undefined);
  pending.set(path, task);
}

/** Resolves at once for an asset with no pending work; otherwise waits, and rethrows its failure. */
export async function awaitPendingAsset(path: string): Promise<void> {
  await pending.get(path);
}
