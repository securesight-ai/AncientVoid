import type { HostMetricRange, HostMetricsDay, HostMetricsHistory, HostMetricsSample } from "@ancientvoid/contracts";
import type { ZodType } from "zod";

/** Verlauf der Messwerte (Implementierung: infrastructure/history.ts, SQLite). */
export interface HostMetricsHistoryPort {
  record(host: string, sample: HostMetricsSample, maxGapMs: number): void;
  history(host: string, key: string, range: HostMetricRange, now: number): HostMetricsHistory;
  today(host: string, now: number): HostMetricsDay | null;
  close(): void;
}

/** Ein gekoppelter Hub, dessen eigenen Host wir beim Lesen mit anzeigen. */
export interface HostMetricsPeer {
  hostId: string;
  url: string;
  token: string;
}

/** Die Peers dieses Hubs (Implementierung: fleet). */
export interface HostMetricsPeers {
  peers(): readonly HostMetricsPeer[];
}

/** GET eines Peers; wirft mit lesbarer Meldung, wenn er nicht antwortet oder zu alt ist. */
export type PeerFetcher = <T>(peer: HostMetricsPeer, path: string, schema: ZodType<T>) => Promise<T>;
