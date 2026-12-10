/**
 * EPIC-P101 T101.22 / P106 T106.61–62 — Ports der Sessions-Presentation.
 * SessionsApi ist die Fassade; Implementierung bis T106.64 in der Kette.
 */

/** EPIC-P106 T106.37: wer sieht, ob eine Sitzung am PC offen ist (Bindung: discovery `claude agents`). */
export interface PcLiveLookup {
  find(nativeSessionId: string): Promise<{ kind: "interactive" | "background"; name: string | null; state: string | null } | null>;
}

/**
 * Öffentliche Sessions-API für HTTP/WS (strukturell SessionsService).
 * Typ aus der Feature-Fassade — kein `@ancientvoid/core` (Zyklus über Hülse).
 */
export type { SessionsService as SessionsApi } from "./sessions-service.ts";
