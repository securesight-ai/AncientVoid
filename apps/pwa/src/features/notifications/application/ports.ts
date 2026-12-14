/** Port-Typen für notifications (T112.87) — kein shared/api-Import. */
import type { HubNotification, SoundCategory } from "../domain/types.ts";

/** Port: Meldungen und offene Freigaben eines Hosts (null = dieser Hub). */
export interface NotificationsClient {
  notifications(after: number): Promise<{ items: HubNotification[]; lastId: number; cachedAt: string | null }>;
  pendingApprovals(): Promise<{ sessionId: string }[]>;
  runNotificationAction(path: string): Promise<unknown>;
}

export interface NotificationsApiPort {
  forHost(hostId: string | null): NotificationsClient;
  peerHostIds(): Promise<string[]>;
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
