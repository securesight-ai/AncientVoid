/** Port-Typen für notifications (T112.87) — kein shared/api-Import. */
import type { HubNotification, SoundCategory } from "../domain/types.ts";

/** Port: Meldungen und offene Freigaben eines Hosts (null = dieser Hub). */
export interface NotificationsClient {
  notifications(after: number): Promise<{ items: HubNotification[]; lastId: number; cachedAt: string | null }>;
  pendingApprovals(): Promise<{ sessionId: string }[]>;
  pakete(update?: { id: string; seit: string; ja: boolean }): Promise<import("@ancientvoid/contracts").PaketCheck | null>;
  runNotificationAction(path: string): Promise<unknown>;
}

export interface NotificationsApiPort {
  forHost(hostId: string | null): NotificationsClient;
}

/** Port: der Hub-Stand der Shell. Die Glocke entscheidet nicht selbst, ob der Hub da ist. */
export interface NotificationsHubPort {
  connection(): "connected" | "reconnecting" | "disconnected";
  /** Partner, die gerade antworten — nur sie werden nach Meldungen gefragt. */
  reachablePeers(): string[];
  /** Sessions dieses Hubs mit offener Freigabe oder Frage. */
  pendingSessions(): string[];
  subscribe(fn: () => void): () => void;
}

/** Port: gelesen-bis je Host (Gerätespeicher). */
export interface ReadMarksPort {
  read(): Record<string, number>;
  save(marks: Record<string, number>): void;
}

export interface NotificationSoundPort {
  playCategory(category: SoundCategory): unknown;
  isMuted(): boolean;
  setMuted(muted: boolean): void;
}

export interface NotificationsShell {
  sessionHash(sessionId: string, hostId: string | null): string;
  registerShortcut(id: string, handler: (e: KeyboardEvent) => void): () => void;
}
