/**
 * EPIC-P106 T106.22 — Composition-Bindung für aimetrics (ADR-0078, ADR-0146): baut den Sampler
 * aus der Hub-Konfiguration (vorher in legacy.ts) und bindet Peers und Peer-Abruf an das Feature.
 */
import { readFile, readdir } from "node:fs/promises";
import { cpus, freemem, hostname, loadavg, totalmem } from "node:os";
import type { HubConfig } from "@ancientvoid/core";
import { createAiMetricsSampler, type AiMetricsSampler, type AiMetricsSamplerDeps, type AiMetricsSamplerServer } from "../features/aimetrics/application/sampler.ts";
import { createAiMetricsFeature, type AiMetricsFeature } from "../features/aimetrics/index.ts";
import { fetchPeerReport } from "../features/aimetrics/infrastructure/peer-report.ts";

/** Nur Ziele im eigenen Netz werden zusätzlich geprobt (`aiMetrics.probeKnown`). */
function isLocalProbe(url: string): boolean {
  try {
    const host = new URL(url).hostname;
    return (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host.endsWith(".ts.net") ||
      host.startsWith("100.") ||
      host.startsWith("10.") ||
      host.startsWith("192.168.")
    );
  } catch {
    return false;
  }
}

/** Sampler aus der Konfiguration; ohne `aiMetrics` keiner. */
export function wireAiMetricsSampler(
  config: HubConfig,
  io: { keyFile(file: string | undefined): string | undefined; logger: AiMetricsSamplerDeps["logger"] },
): AiMetricsSampler | undefined {
  if (!config.aiMetrics) return undefined;
  const servers: AiMetricsSamplerServer[] = config.aiMetrics.servers.map((s) => ({
    url: s.url,
    ...(s.label ? { label: s.label } : {}),
    ...(s.apiKeyFile ? { apiKeyFile: io.keyFile(s.apiKeyFile)! } : {}),
    ...(s.halogenLog ? { halogenLog: io.keyFile(s.halogenLog)! } : {}),
    ...(s.metricsUrl ? { metricsUrl: s.metricsUrl } : {}),
  }));
  if (config.aiMetrics.probeKnown) {
    const seen = new Set(servers.map((s) => s.url));
    for (const m of [config.assistant.model, config.media.vision, config.gatekeeper.model]) {
      if (!m || seen.has(m.url) || !isLocalProbe(m.url)) continue;
      seen.add(m.url);
      servers.push({ url: m.url, ...(m.apiKeyFile ? { apiKeyFile: io.keyFile(m.apiKeyFile)! } : {}) });
    }
  }
  return createAiMetricsSampler({
    intervalSec: config.aiMetrics.intervalSec,
    windowSec: config.aiMetrics.windowSec,
    retentionSamples: config.aiMetrics.retentionSamples,
    hostProbe: config.aiMetrics.hostProbe,
    servers,
    selfLabel: config.hostLabel ?? hostname(),
    deps: {
      fetch: (url, init) => fetch(url, init),
      readFile: async (path) => readFile(path, "utf8").catch(() => null),
      readdir: async (dir) => readdir(dir).catch(() => []),
      os: { loadavg, cpus: () => cpus(), totalmem, freemem },
      now: () => new Date(),
      logger: io.logger,
    },
  });
}

/** Composition Root: Feature mit Sampler (oder ohne), Peers aus fleet und Peer-Abruf. */
export function wireAiMetrics(input: {
  sampler: AiMetricsSampler | undefined;
  mergePeers: boolean;
  peers: AiMetricsFeaturePeers;
  selfLabel: string;
}): AiMetricsFeature {
  return createAiMetricsFeature({
    sampler: input.sampler ?? null,
    mergePeers: input.mergePeers,
    peers: input.peers,
    fetchPeerReport,
    selfLabel: input.selfLabel,
    now: () => new Date(),
  });
}

type AiMetricsFeaturePeers = Parameters<typeof createAiMetricsFeature>[0]["peers"];

/** Für HubAppDeps: app.ts holt Feature-Typen nur über die Composition (D3). */
export type { AiMetricsSampler };
