import type { DeviceExec } from "../application/ports.ts";

export interface DeviceServiceOptions {
  dataDir: string;
  /** Android-SDK-Wurzel (Config `devices.sdkRoot`); Standard: env ANDROID_SDK_ROOT/ANDROID_HOME. */
  sdkRoot?: string;
  /** AVD-Home (Config `devices.avdHome`); Standard: <dataDir>/devices/avd. */
  avdHome?: string;
  avdAllowlist?: string[];
  maxEmulators?: number;
  /** Lease-Cleanup: beendete/archivierte Sessions verlieren die Steuerung. */
  isActive?: (sessionId: string) => boolean;
  /** Testnähen. */
  exec?: DeviceExec;
  kvmPath?: string;
  watchIntervalMs?: number;
  bootTimeoutMs?: number;
  leaseIdleMs?: number;
  reapIntervalMs?: number;
  /** In-App-Setup (2026-11-24): Overrides für Download-Quellen und Paketliste. */
  setup?: { jdkUrl?: string; toolsUrl?: string; packages?: readonly string[] };
}

type EmuState = "starting" | "booting" | "ready" | "stopping" | "stopped" | "unknown";

interface Lease {
  sessionId: string | null;
  owner: string;
  generation: number;
  acquiredAt: string;
  lastSeenAt: number;
}

export interface Instance {
  instanceId: string;
  avdName: string;
  serial: string;
  port: number;
  pid: number;
  argv: string[];
  marker: string;
  startedAt: string;
  state: EmuState;
  generation: number;
  geometryVersion: number;
  seq: number;
  lease: Lease | null;
  lastFrame: { at: number; seq: number; data: Buffer; width: number; height: number; geometryVersion: number } | null;
  watcher: NodeJS.Timeout | null;
  startedAtMs: number;
}

export interface ActiveTest {
  controller: AbortController;
}

export interface JournalRecord {
  t: "started" | "state" | "stopped" | "lease" | "released";
  at: string;
  serial?: string;
  instanceId?: string;
  avdName?: string;
  pid?: number;
  port?: number;
  argv?: string[];
  marker?: string;
  state?: EmuState;
  reason?: string;
  sessionId?: string | null;
  owner?: string;
  generation?: number;
}

export const now = () => new Date().toISOString();
export const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export function escapeXml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}
