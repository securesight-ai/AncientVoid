/**
 * EPIC-P106 T106.45: die öffentliche Seite des Desktop-Features (D2). Routen und Komposition halten
 * sich an diese Typen — nie an `desktop.service.ts`. Bewusst **kein** Rückgriff auf die Klasse: der
 * Typzyklus (api → service → api) wäre eine Grenzverletzung (`no-circular`).
 */
import type {
  CompanionState,
  DeliveredDesktopAction,
  DesktopAction,
  DesktopActionRequest,
  DesktopResult,
} from "@ancientvoid/contracts";

export interface DesktopOptions {
  /** A companion not heard from for this long is offline. */
  onlineMs?: number;
  /** A request not fetched within this time is stale (the view moved on). */
  pickupMs?: number;
  /** Delivered but never reported: the outcome is unknown. */
  reportMs?: number;
  now?: () => number;
}


/** Was die Desktop-Routen vom Dienst verlangen: Begleiter melden Fokus, der Mensch fragt Arbeit an. */
export interface DesktopFacade {
  report(name: string, state: Omit<CompanionState, "name" | "lastSeen" | "online">): CompanionState;
  next(name: string, waitMs: number): Promise<{ actions: DeliveredDesktopAction[]; cancel: string[] }>;
  result(name: string, id: string, r: DesktopResult): DesktopAction | undefined;
  close(): void;
  companions(): CompanionState[];
  request(req: DesktopActionRequest, requestedBy: string): DesktopAction;
  cancel(id: string): DesktopAction | undefined;
  get(id: string): DesktopAction | undefined;
  list(limit?: number): DesktopAction[];
}
