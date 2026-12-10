/**
 * EPIC-P101 T101.22 — Ports der Sessions-Presentation.
 * Implementierung übergangsweise SessionsService in @ancientvoid/core.
 */
import type { SessionsService } from "@ancientvoid/core";

/** Öffentliche Sessions-API für HTTP/WS (strukturell SessionsService). */
export type SessionsApi = SessionsService;

/** EPIC-P106 T106.37: wer sieht, ob eine Sitzung am PC offen ist (Bindung: discovery `claude agents`). */
export interface PcLiveLookup {
  find(nativeSessionId: string): Promise<{ kind: "interactive" | "background"; name: string | null; state: string | null } | null>;
}
