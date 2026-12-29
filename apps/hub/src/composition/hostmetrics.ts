/**
 * EPIC-P106 T106.32 — Composition-Bindung für hostmetrics (ADR-0117, ADR-0146): baut den Service
 * aus der Hub-Konfiguration (vorher in legacy.ts) und bindet Peers und Peer-Abruf an das Feature.
 */
import { resolve } from "node:path";
import { hostname } from "node:os";
import { toHostId } from "@ancientvoid/contracts";
import type { HubConfig } from "./config.ts";
import { createExternalHostCollector, createExternalSource } from "../features/hostmetrics/application/external.ts";
import { createHostCollector } from "../features/hostmetrics/application/collector.ts";
import { createHostMetricsService, type HostMetricsService } from "../features/hostmetrics/application/service.ts";
import { createSshHostCollector } from "../features/hostmetrics/application/ssh-host.ts";
import { createHostmetricsFeature, type HostMetricsFeature } from "../features/hostmetrics/index.ts";
import { HostMetricsHistoryStore } from "../features/hostmetrics/infrastructure/history.ts";
import { localFiles } from "../features/hostmetrics/infrastructure/local-files.ts";
import { fetchPeer } from "../features/hostmetrics/infrastructure/peer-client.ts";
import { externalCommand, nvidiaSmi, sshProbe, statfsBytes } from "../features/hostmetrics/infrastructure/probes.ts";

type HostMetricsLogger = Parameters<typeof createHostMetricsService>[0]["logger"] & {
  error(message: string, fields?: Record<string, unknown>): void;
};

/** EPIC-P81: eigener Host plus Hosts ohne Hub; ohne `hostMetrics.enabled` keiner. */
export function wireHostMetricsService(
  config: HubConfig,
  io: { dataDir: string; keyFile(file: string | undefined): string | undefined; logger: HostMetricsLogger },
): HostMetricsService | undefined {
  if (!config.hostMetrics.enabled) return undefined;
  const path = resolve(io.dataDir, "hostmetrics.db");
  let history: HostMetricsHistoryStore;
  try {
    history = new HostMetricsHistoryStore(path);
  } catch (err) {
    // Monitoring darf den Hub nicht am Start hindern (AC-P81-4).
    io.logger.error("host metrics disabled: history unavailable", { path, error: String(err) });
    return undefined;
  }
  if (history.recoveredFrom) io.logger.error("host metrics history was corrupt and has been set aside", { path: history.recoveredFrom });
  const nowMs = () => Date.now();
  // Eintrag ohne `host` hängt am eigenen Hub-Host (ADR-0186); mit `host` wird er ein eigener Host der Art external.
  const external = (s: { id: string; intervalSec: number; command: string[] }) =>
    createExternalSource({ id: s.id, intervalSec: s.intervalSec, nowMs, run: () => externalCommand(s.command) });
  return createHostMetricsService({
    history,
    nowMs,
    logger: io.logger,
    sources: [
      {
        id: config.hostId ?? toHostId(hostname()),
        label: config.hostLabel ?? hostname(),
        kind: "hub",
        intervalSec: config.hostMetrics.intervalSec,
        collector: createHostCollector(
          { files: localFiles(), nowMs, nvidiaSmi, statfs: statfsBytes },
          config.hostMetrics.externalSources.filter((s) => !s.host).map(external),
        ),
      },
      ...config.hostMetrics.externalSources.flatMap((s) =>
        s.host ? [{ id: s.host, label: s.host, kind: "external" as const, intervalSec: s.intervalSec, collector: createExternalHostCollector(external(s), nowMs) }] : [],
      ),
      ...config.hostMetrics.sshHosts.map((h) => ({
        id: h.id,
        label: h.label ?? h.id,
        kind: "ssh" as const,
        intervalSec: h.intervalSec,
        collector: createSshHostCollector({ nowMs, run: () => sshProbe(h.target, io.keyFile(h.identityFile)) }),
      })),
    ],
  });
}

/** Composition Root: Feature mit Service (oder ohne), Peers aus fleet und Peer-Abruf. */
export function wireHostMetrics(input: {
  service: HostMetricsService | undefined;
  mergePeers: boolean;
  peers: Parameters<typeof createHostmetricsFeature>[0]["peers"];
}): HostMetricsFeature {
  return createHostmetricsFeature({
    service: input.service ?? null,
    peers: input.peers,
    mergePeers: input.mergePeers,
    fetchPeer,
    now: () => new Date(),
  });
}

/** Für HubAppDeps: HubAppDeps holt Feature-Typen nur über die Composition (D3). */
export type { HostMetricsService };
