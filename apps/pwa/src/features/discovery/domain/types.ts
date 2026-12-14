/** ADR-0011 — eine vom Hub oder Provider-Scan gefundene Session (domain-rein). */
export interface DiscoveredSession {
  hubSessionId: string | null;
  project: string;
  adapter: string;
  status: string;
  controlMode: "observed" | "managed" | "controllable" | "mirror";
  harness: string;
  hostId: string;
  nativeSessionId: string | null;
  observedAt: string;
  unsupportedResume: boolean;
  fork: boolean;
  parentSessionId: string | null;
  title?: string | null;
  preview?: string | null;
  live?: boolean;
  worktree?: string | null;
  temporary?: boolean;
}
