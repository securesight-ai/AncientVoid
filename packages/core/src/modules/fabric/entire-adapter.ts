import {
  EntireCleanupResult,
  EntireObserveResult,
  EntirePrepareResult,
  EntireProbeResult,
  EntireResolveResult,
  EntireRestoreContextResult,
  EntireSyncApprovedResult,
  ProvenanceManifest,
  ProvenanceValidation,
  type EntireCapability,
  type FabricProvenanceProfile,
  type FabricSyncPolicy,
  type ProvenanceManifest as ProvenanceManifestT,
  type ProvenanceValidation as ProvenanceValidationT,
  type ProvenanceValidationCode,
  FABRIC_SCHEMA_VERSION,
} from "@ancientvoid/contracts";
import { QUALIFIED_HARNESS_CANDIDATES } from "./harness-hooks.ts";

/**
 * EPIC-P96 T96.13a: Hub-EntireAdapter + Broker-Provenance-Validierung.
 * Keine Entire-Server-APIs; CLI nur über injizierbaren Runner (AC-P96-12/13).
 * Kandidaten-Harnesses: shared mit T96.13b Harness-Hooks.
 */

export type EntireCliRunner = (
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
export interface ProvenanceExpectedContext {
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

function validation(partial: {
  ok: boolean;
  code: ProvenanceValidationCode;
  detail: string;
  captureStatus: ProvenanceManifestT["captureStatus"];
  syncStatus: ProvenanceManifestT["syncStatus"];
  provenancePresent: boolean;
  profile: FabricProvenanceProfile;
  syncPolicy: FabricSyncPolicy;
  recoverySuggested?: boolean;
  contractDigest?: string | null;
  baseSha?: string | null;
  candidateSha?: string | null;
  attemptId?: string | null;
}): ProvenanceValidationT {
  return ProvenanceValidation.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    recoverySuggested: false,
    contractDigest: null,
    baseSha: null,
    candidateSha: null,
    attemptId: null,
    ...partial,
  });
}

/**
 * Broker-Validierung: forged/stale Manifest abweisen; Profil nie stillschweigend
 * downgraden; Sync-Policy und Quarantäne ehrlich (AC-P96-12/13).
 */
export function validateProvenanceManifest(input: ValidateProvenanceInput): ProvenanceValidationT {
  const { expected, profile, syncPolicy } = input;

  if (input.profileOverride != null && input.profileOverride !== profile) {
    return validation({
      ok: false,
      code: "profile_downgrade",
      detail: `Stiller Profil-Wechsel verboten: Root=${profile}, Override=${input.profileOverride}`,
      captureStatus: "unavailable",
      syncStatus: "not-required",
      provenancePresent: false,
      profile,
      syncPolicy,
    });
  }

  const parsed = ProvenanceManifest.safeParse(input.proposed);
  if (!parsed.success) {
    const msg = parsed.error.issues[0]?.message ?? "schema";
    return validation({
      ok: false,
      code: "schema_invalid",
      detail: `ProvenanceManifest ungültig: ${msg}`,
      captureStatus: "unavailable",
      syncStatus: "not-required",
      provenancePresent: false,
      profile,
      syncPolicy,
      recoverySuggested: profile === "required",
    });
  }
  const m = parsed.data;

  const idMismatch =
    m.repoId !== expected.repoId ||
    m.projectId !== expected.projectId ||
    m.factoryId !== expected.factoryId ||
    m.taskId !== expected.taskId ||
    m.attemptId !== expected.attemptId;
  if (idMismatch) {
    return validation({
      ok: false,
      code: "forged_ids",
      detail: "Manifest-IDs weichen vom Broker-Kontext ab (forged)",
      captureStatus: m.captureStatus,
      syncStatus: m.syncStatus,
      provenancePresent: false,
      profile,
      syncPolicy,
      attemptId: m.attemptId,
      contractDigest: m.contractDigest,
      baseSha: m.baseSha,
      candidateSha: m.candidateSha,
    });
  }

  if (m.planRevision !== expected.planRevision) {
    return validation({
      ok: false,
      code: "stale_revision",
      detail: `planRevision ${m.planRevision} ≠ erwartet ${expected.planRevision}`,
      captureStatus: m.captureStatus,
      syncStatus: m.syncStatus,
      provenancePresent: false,
      profile,
      syncPolicy,
      attemptId: m.attemptId,
      contractDigest: m.contractDigest,
      baseSha: m.baseSha,
      candidateSha: m.candidateSha,
    });
  }

  if (m.contractDigest !== expected.contractDigest) {
    return validation({
      ok: false,
      code: "stale_contract",
      detail: "contractDigest weicht ab (stale/forged)",
      captureStatus: m.captureStatus,
      syncStatus: m.syncStatus,
      provenancePresent: false,
      profile,
      syncPolicy,
      attemptId: m.attemptId,
      contractDigest: m.contractDigest,
      baseSha: m.baseSha,
      candidateSha: m.candidateSha,
    });
  }

  if (m.baseSha !== expected.baseSha) {
    return validation({
      ok: false,
      code: "stale_sha",
      detail: `baseSha ${m.baseSha} ≠ erwartet ${expected.baseSha}`,
      captureStatus: m.captureStatus,
      syncStatus: m.syncStatus,
      provenancePresent: false,
      profile,
      syncPolicy,
      attemptId: m.attemptId,
      contractDigest: m.contractDigest,
      baseSha: m.baseSha,
      candidateSha: m.candidateSha,
    });
  }

  if (expected.candidateSha != null && m.candidateSha !== expected.candidateSha) {
    return validation({
      ok: false,
      code: "stale_sha",
      detail: `candidateSha weicht ab`,
      captureStatus: m.captureStatus,
      syncStatus: m.syncStatus,
      provenancePresent: false,
      profile,
      syncPolicy,
      attemptId: m.attemptId,
      contractDigest: m.contractDigest,
      baseSha: m.baseSha,
      candidateSha: m.candidateSha,
    });
  }

  if (expected.sessionIds && expected.sessionIds.length > 0) {
    const proposed = new Set(m.sessionIds);
    for (const sid of expected.sessionIds) {
      if (!proposed.has(sid)) {
        return validation({
          ok: false,
          code: "forged_ids",
          detail: `Session ${sid} fehlt im Manifest (Vermischung/Forge)`,
          captureStatus: m.captureStatus,
          syncStatus: m.syncStatus,
          provenancePresent: false,
          profile,
          syncPolicy,
          attemptId: m.attemptId,
          contractDigest: m.contractDigest,
          baseSha: m.baseSha,
          candidateSha: m.candidateSha,
        });
      }
    }
  }

  if (m.syncStatus === "quarantined") {
    return validation({
      ok: false,
      code: "quarantined",
      detail: "Sync quarantined — nie umgehen (AC-P96-13)",
      captureStatus: m.captureStatus,
      syncStatus: "quarantined",
      provenancePresent: false,
      profile,
      syncPolicy,
      attemptId: m.attemptId,
      contractDigest: m.contractDigest,
      baseSha: m.baseSha,
      candidateSha: m.candidateSha,
    });
  }

  if (syncPolicy === "local-only" && m.syncStatus === "verified-remote") {
    return validation({
      ok: false,
      code: "sync_policy_violation",
      detail: "syncPolicy=local-only verbietet verified-remote",
      captureStatus: m.captureStatus,
      syncStatus: m.syncStatus,
      provenancePresent: false,
      profile,
      syncPolicy,
      attemptId: m.attemptId,
      contractDigest: m.contractDigest,
      baseSha: m.baseSha,
      candidateSha: m.candidateSha,
    });
  }

  if (syncPolicy === "private-required" && m.syncStatus !== "verified-remote") {
    return validation({
      ok: false,
      code: "sync_policy_violation",
      detail: "syncPolicy=private-required verlangt verified-remote vor Freigabe",
      captureStatus: m.captureStatus,
      syncStatus: m.syncStatus,
      provenancePresent: false,
      profile,
      syncPolicy,
      attemptId: m.attemptId,
      contractDigest: m.contractDigest,
      baseSha: m.baseSha,
      candidateSha: m.candidateSha,
    });
  }

  if (m.captureStatus === "captured") {
    const resolved = new Set(expected.resolvedCheckpointIds ?? m.checkpointIds);
    const missing = m.checkpointIds.filter((id) => !resolved.has(id));
    if (m.checkpointIds.length === 0 || missing.length > 0) {
      return validation({
        ok: false,
        code: "checkpoint_missing",
        detail:
          m.checkpointIds.length === 0
            ? "captured ohne checkpointIds"
            : `Checkpoints nicht auflösbar: ${missing.join(",")}`,
        captureStatus: m.captureStatus,
        syncStatus: m.syncStatus,
        provenancePresent: false,
        profile,
        syncPolicy,
        recoverySuggested: profile === "required",
        attemptId: m.attemptId,
        contractDigest: m.contractDigest,
        baseSha: m.baseSha,
        candidateSha: m.candidateSha,
      });
    }
  }

  if (profile === "required") {
    if (m.captureStatus === "unavailable" || m.captureStatus === "pending") {
      return validation({
        ok: false,
        code: "capture_required_missing",
        detail: `provenanceProfile=required, captureStatus=${m.captureStatus}`,
        captureStatus: m.captureStatus,
        syncStatus: m.syncStatus,
        provenancePresent: false,
        profile,
        syncPolicy,
        recoverySuggested: true,
        attemptId: m.attemptId,
        contractDigest: m.contractDigest,
        baseSha: m.baseSha,
        candidateSha: m.candidateSha,
      });
    }
  }

  // best-effort: fehlende Capture transparent, Gates unverändert (kein Downgrade).
  const present =
    profile === "best-effort"
      ? true
      : m.captureStatus === "captured" || m.captureStatus === "not-applicable";

  return validation({
    ok: true,
    code: "ok",
    detail:
      profile === "best-effort" && (m.captureStatus === "unavailable" || m.captureStatus === "pending")
        ? `best-effort: Capture ${m.captureStatus} transparent dokumentiert`
        : "ProvenanceManifest gültig",
    captureStatus: m.captureStatus,
    syncStatus: m.syncStatus,
    provenancePresent: present,
    profile,
    syncPolicy,
    attemptId: m.attemptId,
    contractDigest: m.contractDigest,
    baseSha: m.baseSha,
    candidateSha: m.candidateSha,
  });
}

/** Mappt Validierungscode auf ReleaseGate-Codes. */
export function provenanceValidationToReleaseCode(
  code: ProvenanceValidationCode,
):
  | "ok"
  | "provenance_required_missing"
  | "provenance_forged"
  | "provenance_stale"
  | "provenance_quarantined"
  | "sync_policy_violation" {
  switch (code) {
    case "ok":
      return "ok";
    case "capture_required_missing":
    case "checkpoint_missing":
      return "provenance_required_missing";
    case "forged_ids":
    case "schema_invalid":
    case "profile_downgrade":
      return "provenance_forged";
    case "stale_revision":
    case "stale_sha":
    case "stale_contract":
      return "provenance_stale";
    case "quarantined":
      return "provenance_quarantined";
    case "sync_policy_violation":
      return "sync_policy_violation";
  }
}

/**
 * Hub-EntireAdapter: Fabric-interne Namen, kein Server-API.
 * Factory Session-Capture: harness-hooks.ts (T96.13b).
 */
export class FabricEntireAdapter {
  private readonly opts: FabricEntireAdapterOptions;
  private lastProbe: EntireProbeResult | null = null;

  constructor(opts: FabricEntireAdapterOptions = {}) {
    this.opts = opts;
  }

  get adapterStatus(): "ready" | "unavailable" | "deferred" {
    if (!this.lastProbe) return "deferred";
    return this.lastProbe.adapterStatus;
  }

  async probe(input: EntireProbeInput = {}): Promise<EntireProbeResult> {
    const harness = input.harness?.trim() || null;
    if (harness && !QUALIFIED_HARNESS_CANDIDATES.has(harness)) {
      const result = EntireProbeResult.parse({
        schemaVersion: FABRIC_SCHEMA_VERSION,
        capability: "unsupported" satisfies EntireCapability,
        adapterStatus: "unavailable",
        entireVersion: null,
        backend: null,
        harness,
        detail: `Harness ${harness} nicht qualifiziert (Capability unsupported)`,
      });
      this.lastProbe = result;
      return result;
    }

    const run = this.opts.run;
    if (!run) {
      const result = EntireProbeResult.parse({
        schemaVersion: FABRIC_SCHEMA_VERSION,
        capability: "unavailable",
        adapterStatus: "unavailable",
        entireVersion: null,
        backend: null,
        harness,
        detail: "Entire-CLI nicht eingerichtet (air-gapped/local ok)",
      });
      this.lastProbe = result;
      return result;
    }

    const out = await run(["version", "--json"], { timeoutMs: 5_000 });
    if (!out.ok) {
      const result = EntireProbeResult.parse({
        schemaVersion: FABRIC_SCHEMA_VERSION,
        capability: "unavailable",
        adapterStatus: "unavailable",
        entireVersion: null,
        backend: null,
        harness,
        detail: out.message,
      });
      this.lastProbe = result;
      return result;
    }

    let backend: string | null = this.opts.pinnedBackend ?? "git-refs";
    let version: string | null;
    try {
      const json = JSON.parse(out.stdout) as { version?: string; backend?: string };
      version = typeof json.version === "string" ? json.version.slice(0, 80) : null;
      if (typeof json.backend === "string") backend = json.backend.slice(0, 80);
    } catch {
      const line = out.stdout.trim().split("\n")[0] ?? "";
      version = line.slice(0, 80) || null;
    }

    if (this.opts.pinnedEntireVersion && version && version !== this.opts.pinnedEntireVersion) {
      const result = EntireProbeResult.parse({
        schemaVersion: FABRIC_SCHEMA_VERSION,
        capability: "unavailable",
        adapterStatus: "unavailable",
        entireVersion: version,
        backend,
        harness,
        detail: `Entire-Version ${version} ≠ gepinnt ${this.opts.pinnedEntireVersion}`,
      });
      this.lastProbe = result;
      return result;
    }

    const result = EntireProbeResult.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      capability: "supported",
      adapterStatus: "ready",
      entireVersion: version ?? this.opts.pinnedEntireVersion ?? "unknown",
      backend,
      harness,
      detail: "Entire-CLI erreichbar",
    });
    this.lastProbe = result;
    return result;
  }

  prepare(input: EntirePrepareInput): EntirePrepareResult {
    if (input.noChange) {
      return EntirePrepareResult.parse({
        schemaVersion: FABRIC_SCHEMA_VERSION,
        prepared: true,
        captureStatus: "not-applicable",
        detail: "No-Change-Task — Capture not-applicable",
      });
    }
    if (input.probe.capability !== "supported" || input.probe.adapterStatus !== "ready") {
      if (input.profile === "required") {
        return EntirePrepareResult.parse({
          schemaVersion: FABRIC_SCHEMA_VERSION,
          prepared: false,
          captureStatus: "unavailable",
          detail: `required-Capture: Probe nicht ready (${input.probe.detail})`,
        });
      }
      return EntirePrepareResult.parse({
        schemaVersion: FABRIC_SCHEMA_VERSION,
        prepared: false,
        captureStatus: "unavailable",
        detail: `best-effort: Capture unavailable — ${input.probe.detail}`,
      });
    }
    return EntirePrepareResult.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      prepared: true,
      captureStatus: "pending",
      detail: "Workspace für Capture vorbereitet",
    });
  }

  observe(input: EntireObserveInput): EntireObserveResult {
    const sessionIds = [...(input.sessionIds ?? [])];
    const checkpointIds = [...(input.checkpointIds ?? [])];
    if (input.probe.adapterStatus !== "ready") {
      return EntireObserveResult.parse({
        schemaVersion: FABRIC_SCHEMA_VERSION,
        captureStatus: input.expectsCapture === false ? "not-applicable" : "unavailable",
        syncStatus: "not-required",
        sessionIds,
        checkpointIds: [],
        detail: input.probe.detail,
      });
    }
    if (input.expectsCapture === false) {
      return EntireObserveResult.parse({
        schemaVersion: FABRIC_SCHEMA_VERSION,
        captureStatus: "not-applicable",
        syncStatus: "not-required",
        sessionIds,
        checkpointIds: [],
        detail: "Kein Capture erwartet",
      });
    }
    if (checkpointIds.length > 0) {
      return EntireObserveResult.parse({
        schemaVersion: FABRIC_SCHEMA_VERSION,
        captureStatus: "captured",
        syncStatus: "local",
        sessionIds,
        checkpointIds,
        detail: "Checkpoints beobachtet (lokal)",
      });
    }
    return EntireObserveResult.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      captureStatus: "pending",
      syncStatus: "local",
      sessionIds,
      checkpointIds: [],
      detail: "Capture ausstehend",
    });
  }

  resolve(input: EntireResolveInput): EntireResolveResult {
    const known = new Set(input.knownCheckpointIds ?? input.checkpointIds);
    const unresolved: string[] = [];
    const refs: string[] = [];
    for (const id of input.checkpointIds) {
      if (!known.has(id)) {
        unresolved.push(id);
        continue;
      }
      refs.push(input.objectRefs?.[id] ?? `refs/entire/checkpoints/${id}`);
    }
    return EntireResolveResult.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      ok: unresolved.length === 0,
      checkpointObjectRefs: refs,
      unresolvedIds: unresolved,
      detail:
        unresolved.length === 0
          ? `${refs.length} Checkpoint(s) aufgelöst`
          : `Unaufgelöst: ${unresolved.join(",")}`,
    });
  }

  syncApproved(input: EntireSyncApprovedInput): EntireSyncApprovedResult {
    if (input.quarantined || input.syncStatus === "quarantined") {
      return EntireSyncApprovedResult.parse({
        schemaVersion: FABRIC_SCHEMA_VERSION,
        approved: false,
        syncStatus: "quarantined",
        remote: null,
        detail: "Quarantäne — Sync verweigert",
      });
    }
    if (input.syncPolicy === "local-only") {
      return EntireSyncApprovedResult.parse({
        schemaVersion: FABRIC_SCHEMA_VERSION,
        approved: false,
        syncStatus: "local",
        remote: null,
        detail: "syncPolicy=local-only — kein Remote-Sync (kein Cloud-Zwang)",
      });
    }
    const remote = input.remote?.trim() || null;
    const allow = this.opts.authorizedPrivateRemotes ?? [];
    if (!this.opts.privateSyncAuthorized) {
      return EntireSyncApprovedResult.parse({
        schemaVersion: FABRIC_SCHEMA_VERSION,
        approved: false,
        syncStatus: "pending",
        remote,
        detail: "Privater Sync nicht autorisiert",
      });
    }
    if (!remote || !allow.includes(remote)) {
      return EntireSyncApprovedResult.parse({
        schemaVersion: FABRIC_SCHEMA_VERSION,
        approved: false,
        syncStatus: "pending",
        remote,
        detail: remote
          ? `Remote nicht in privater Allowlist: ${remote}`
          : "Kein Remote angegeben",
      });
    }
    return EntireSyncApprovedResult.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      approved: true,
      syncStatus: "verified-remote",
      remote,
      detail: "Privater Sync autorisiert",
    });
  }

  restoreContext(input: EntireRestoreContextInput): EntireRestoreContextResult {
    if (!input.leaseValid) {
      return EntireRestoreContextResult.parse({
        schemaVersion: FABRIC_SCHEMA_VERSION,
        restored: false,
        detail: "Lease ungültig — kein Entire-Resume",
      });
    }
    if (!input.shaAllowed) {
      return EntireRestoreContextResult.parse({
        schemaVersion: FABRIC_SCHEMA_VERSION,
        restored: false,
        detail: "SHA nicht erlaubt — neuer Versuch",
      });
    }
    if (input.checkpointId && input.checkpointResolved === false) {
      return EntireRestoreContextResult.parse({
        schemaVersion: FABRIC_SCHEMA_VERSION,
        restored: false,
        detail: "Checkpoint nicht auflösbar",
      });
    }
    return EntireRestoreContextResult.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      restored: true,
      detail: "Kontext-Restore zulässig (isolierter Workspace)",
    });
  }

  cleanup(input: EntireCleanupInput): EntireCleanupResult {
    if (!input.durableConfirmed) {
      return EntireCleanupResult.parse({
        schemaVersion: FABRIC_SCHEMA_VERSION,
        cleaned: false,
        detail: "Dauerhaftigkeit nicht bestätigt — Cleanup zurückgestellt",
      });
    }
    return EntireCleanupResult.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      cleaned: true,
      detail: "Cleanup nach bestätigter Dauerhaftigkeit",
    });
  }
}
