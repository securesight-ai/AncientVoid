/** Port-Typen für discovery (T112.80) — kein shared/api-Import. */
import type { DiscoveredSession } from "../domain/types.ts";

export type { DiscoveredSession };

export interface DiscoveryPage {
  items: DiscoveredSession[];
  nextCursor: number | null;
}

/** Session nach Öffnen/Übernehmen — strukturell kompatibel zu OverviewSession. */
export interface DiscoveryOpenedSession {
  id: string;
  adapter: string;
  project: string;
  status: string;
  createdAt: string;
  model: string | null;
  lastSeq: number;
  costUsd: number;
  updatedAt: string;
  tokensEst: number;
  hostId?: string;
  title?: string | null;
  archived?: boolean;
  pinned?: boolean;
  lastActivity?: { text: string; type: string; at: string } | null;
  focus?: { text: string } | null;
  originIntent?: string | null;
  handoverFrom?: string | null;
}

export interface CreateDiscoverySessionBody {
  adapter?: string;
  project: string;
  adoptNativeSessionId?: string;
  adoptFork?: boolean;
  title?: string;
  mirrorNativeSessionId?: string;
}

/** Port: Hub-HTTP für Discovery (T112.80). */
export interface DiscoveryClient {
  adapters(): Promise<{ id: string }[]>;
  discovery(cursor?: number, limit?: number, filter?: { q?: string; adapter?: string }): Promise<DiscoveryPage>;
  session(id: string): Promise<DiscoveryOpenedSession>;
  createSession(body: CreateDiscoverySessionBody): Promise<DiscoveryOpenedSession>;
}

/** Port: ID in Zwischenablage/Ablage (kein shared/clipboard-copy). */
export interface DiscoveryCopyPort {
  copyId(text: string): Promise<boolean>;
}
