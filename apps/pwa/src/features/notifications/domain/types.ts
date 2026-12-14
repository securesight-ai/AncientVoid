export type SoundCategory = "error" | "action" | "done" | "info";

/** Meldung, wie der Hub sie liefert (`GET /api/notifications`). */
export interface HubNotification {
  id: number;
  sessionId: string;
  level: "info" | "success" | "warning" | "error";
  title: string;
  detail: string | null;
  kind: string;
  createdAt: string;
  /** EPIC-P67 T67.6: optionaler Aktionsknopf (z. B. „Jetzt aktualisieren“ beim Main-Sync). */
  action?: { label: string; method: "POST"; path: string } | null;
  /** EPIC-P61 T61.7 / ADR-0101: Katalogschlüssel + Params für Hub-eigene Texte; title bleibt deutscher Fallback. */
  messageKey?: string | null;
  params?: Record<string, string | number> | null;
}
