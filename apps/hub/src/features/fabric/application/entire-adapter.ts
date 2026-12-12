/**
 * EPIC-P96 T96.13a: Hub-EntireAdapter + Broker-Provenance-Validierung.
 * Keine Entire-Server-APIs; CLI nur über injizierbaren Runner (AC-P96-12/13).
 * P112 T112.54: Typen/Validierung ausgelagert (N11 ≤400).
 */
import {
  EntireCleanupResult,
  EntireObserveResult,
  EntirePrepareResult,
  EntireProbeResult,
  EntireResolveResult,
  EntireRestoreContextResult,
  EntireSyncApprovedResult,
  type EntireCapability,
  FABRIC_SCHEMA_VERSION,
} from "@ancientvoid/contracts";
import { QUALIFIED_HARNESS_CANDIDATES } from "./harness-hooks.ts";
import type {
  EntireCleanupInput,
  EntireObserveInput,
  EntirePrepareInput,
  EntireProbeInput,
  EntireResolveInput,
  EntireRestoreContextInput,
  EntireSyncApprovedInput,
  FabricEntireAdapterOptions,
} from "./entire-adapter-types.ts";

export { provenanceValidationToReleaseCode } from "../domain/provenance-codes.ts";
export type {
  EntireCleanupInput,
  EntireObserveInput,
  EntirePrepareInput,
  EntireProbeInput,
  EntireResolveInput,
  EntireRestoreContextInput,
  EntireSyncApprovedInput,
  FabricEntireAdapterOptions,
} from "./entire-adapter-types.ts";
export { validateProvenanceManifest } from "./validate-provenance.ts";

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

