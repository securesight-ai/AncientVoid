/**
 * EPIC-P96 T96.13a / P112 T112.54: Typen für Hub-EntireAdapter + Provenance.
 */
import type {
  EntireProbeResult,
  FabricProvenanceProfile,
  FabricSyncPolicy,
  ProvenanceManifest as ProvenanceManifestT,
} from "@ancientvoid/contracts";

type EntireCliRunner = (
  args: readonly string[],
  opts?: { timeoutMs?: number },
) => Promise<
  | { ok: true; stdout: string }
  | { ok: false; reason: "cli_missing" | "timeout" | "error" | "format"; message: string }
>;

export interface FabricEntireAdapterOptions {
  /** Injizierbarer CLI-Runner; fehlt → probe = unavailable (air-gapped ok). */
  run?: EntireCliRunner;
  /** Autorisierte private Sync-Remotes (nie Cloud). Leer = kein Sync. */
  authorizedPrivateRemotes?: readonly string[];
  /** Explizite Freigabe für privaten Sync (Mensch/Policy). */
  privateSyncAuthorized?: boolean;
  pinnedEntireVersion?: string;
  pinnedBackend?: string;
}

export interface EntireProbeInput {
  harness?: string | null;
}

export interface EntirePrepareInput {
  profile: FabricProvenanceProfile;
  probe: EntireProbeResult;
  /** true = No-Change / rein lesend → Capture not-applicable. */
  noChange?: boolean;
}

export interface EntireObserveInput {
  /** Beobachtete Session-IDs (Runner/Harness). */
  sessionIds?: readonly string[];
  /** Beobachtete Checkpoint-IDs (nicht vertrauenswürdig bis resolve). */
  checkpointIds?: readonly string[];
  /** true wenn Commit-/Agentenarbeit Capture erwartet. */
  expectsCapture?: boolean;
  /** Probe-Ergebnis — steuert pending vs unavailable. */
  probe: EntireProbeResult;
}

export interface EntireResolveInput {
  checkpointIds: readonly string[];
  /** Bekannte/auflösbare Checkpoint-IDs (Broker/Runner). */
  knownCheckpointIds?: readonly string[];
  /** Optional: Objekt-Refs parallel zu knownCheckpointIds. */
  objectRefs?: Readonly<Record<string, string>>;
}

export interface EntireSyncApprovedInput {
  syncPolicy: FabricSyncPolicy;
  /** Vorgeschlagenes Remote (nur private Allowlist). */
  remote?: string | null;
  /** Capture/Sync-Status vor Sync. */
  syncStatus?: ProvenanceManifestT["syncStatus"];
  quarantined?: boolean;
}

export interface EntireRestoreContextInput {
  leaseValid: boolean;
  shaAllowed: boolean;
  checkpointId?: string | null;
  checkpointResolved?: boolean;
}

export interface EntireCleanupInput {
  durableConfirmed: boolean;
}

/** Erwarteter Broker-Kontext — Worker-Vorschlag muss exakt passen (Q24). */
interface ProvenanceExpectedContext {
  repoId: string;
  projectId: string;
  factoryId: string;
  taskId: string;
  attemptId: string;
  planRevision: number;
  contractDigest: string;
  baseSha: string;
  candidateSha?: string | null;
  sessionIds?: readonly string[];
  /** Aufgelöste Checkpoint-IDs (nach resolve); bei captured Pflicht. */
  resolvedCheckpointIds?: readonly string[];
}

export interface ValidateProvenanceInput {
  proposed: unknown;
  expected: ProvenanceExpectedContext;
  profile: FabricProvenanceProfile;
  syncPolicy: FabricSyncPolicy;
  /**
   * Versuch, required heimlich als best-effort zu behandeln — immer Reject.
   * Nur Root-ProjectSpec darf das Profil setzen.
   */
  profileOverride?: FabricProvenanceProfile | null;
}
