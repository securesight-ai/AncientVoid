import type { PentestBackendStatus, ScanBackendDecl, ScanTargetEntry } from "@ancientvoid/contracts";
import { createScanHttpBackend, type ScanBackend, type ScanBackendDeps } from "./backend.ts";
import { createScanArtexBackend } from "./backend-artex.ts";
import type { ScanServiceConfig } from "./service-types.ts";

/** EPIC-P93: ein Backend der Weiche — Deklaration, Adapter, Probe-Zustand. */
export interface ScanBackendEntry {
  decl: ScanBackendDecl;
  backend: ScanBackend;
  state: PentestBackendStatus["state"];
  detail: string | null;
  checkedAt: string | null;
  /** ÄNDERBAR ist nur ARTEX (AC-P93-7): das Deck nimmt kein Profil pro Aufruf an. */
  editable: boolean;
}

/** Die Weiche: deklarierte Backends, sonst das Einzel-Backend aus `backendUrl` (P80). */
export function buildScanBackends(config: ScanServiceConfig, deps: ScanBackendDeps): ScanBackendEntry[] {
  const deklariert = config.backends ?? [];
  const Liste = deklariert.length > 0
    ? deklariert
    : config.backendUrl && config.enabled
      ? [deckFallbackDecl(config)]
      : [];
  return Liste.map((decl): ScanBackendEntry => ({
    decl,
    backend:
      decl.kind === "artex"
        ? createScanArtexBackend(
            {
              url: decl.url,
              pollIntervalMs: decl.pollIntervalMs ?? config.probeIntervalMs,
              timeoutMs: decl.jobTimeoutMs ?? config.timeoutMs,
              ...(decl.credentialsFile ? { credentialsFile: decl.credentialsFile } : {}),
            },
            deps,
          )
        : createScanHttpBackend(
            { url: decl.url, timeoutMs: decl.jobTimeoutMs ?? config.timeoutMs, ...(decl.credentialsFile ? { credentialsFile: decl.credentialsFile } : {}) },
            deps,
          ),
    state: "unknown",
    detail: "noch nicht geprüft",
    checkedAt: null,
    editable: decl.kind === "artex",
  }));
}

/** EPIC-P93: die alte Einzel-Backend-Konfiguration als Deck-Deklaration — unverändertes Verhalten. */
function deckFallbackDecl(config: ScanServiceConfig): ScanBackendDecl {
  return {
    id: "default",
    kind: "deck-http",
    label: "SiLenT-Deck",
    url: config.backendUrl ?? "",
    profiles: ["quick", "services", "full"],
    targets: config.targets,
    enabled: true,
    ...(config.credentialsFile ? { credentialsFile: config.credentialsFile } : {}),
  };
}

export function collectTargets(backends: ScanBackendEntry[], fallback: ScanTargetEntry[]): ScanTargetEntry[] {
  if (backends.length === 0) return fallback;
  const alle = new Map<string, ScanTargetEntry>();
  for (const entry of backends) for (const t of entry.decl.targets) if (!alle.has(t.target)) alle.set(t.target, t);
  return [...alle.values()];
}
