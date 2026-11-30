import { useSyncExternalStore } from "react";

interface CompassConnectionState {
  /** Compass accepted the saved token. Anything else shows the chip as grey. */
  connected: boolean;
  /** The paste modal is open. */
  connectOpen: boolean;
}

let state: CompassConnectionState = { connected: false, connectOpen: false };
const listeners = new Set<() => void>();

function setState(next: Partial<CompassConnectionState>): void {
  state = { ...state, ...next };
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useCompassConnection(): CompassConnectionState {
  return useSyncExternalStore(subscribe, () => state);
}

export function markCompassConnected(): void {
  setState({ connected: true, connectOpen: false });
}

export function markCompassDisconnected(): void {
  setState({ connected: false });
}

/** A later 401 from Compass: the token has expired, so the chip goes grey and the modal comes back. */
export function reportCompassRejected(): void {
  setState({ connected: false, connectOpen: true });
}

export function openCompassConnect(): void {
  setState({ connectOpen: true });
}

export function closeCompassConnect(): void {
  setState({ connectOpen: false });
}
