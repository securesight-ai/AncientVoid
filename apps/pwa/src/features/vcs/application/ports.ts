import type { VcsSurface, VcsSurfacesReport } from "@ancientvoid/contracts";

/** Schmale Session-Sicht für die Rail — kein shared/api. */
export interface VcsSession {
  id: string;
  hostId?: string | null;
  project?: string;
}

export interface VcsClient {
  surfaces: (sessionId: string, hostId?: string | null) => Promise<VcsSurfacesReport>;
}

export interface VcsHashes {
  forge: (sessionId: string, hostId?: string | null) => string;
  git: (sessionId: string, hostId?: string | null) => string;
}

export type { VcsSurface };
