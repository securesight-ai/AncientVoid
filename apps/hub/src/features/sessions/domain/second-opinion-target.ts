/**
 * EPIC-P117 T117.11 / ADR-0155 §3 „Lebenszyklus": was das Journal eines Ziels über seinen einen Zug
 * sagt — rein, über dem Strom (K7): die Bestätigung der Isolation, das Ende des Zugs und die Antwort
 * als Bausteine (Text oder Blob-Verweis, K5). Was nicht gemeldet ist, bleibt „nicht gemeldet" — nie
 * still „in Ordnung".
 */
import type { NormalizedEvent } from "@ancientvoid/contracts";

/** Zu welchem Auftrag ein technisches Ziel gehört: `session.created { technical, requestId }` und die Ankunft (T117.10). */
export interface SecondOpinionZiel {
  requestId: string;
  fromSessionId: string | null;
}

/** Liest Auftrag und Quelle aus dem Journal des Ziels; `handoverFrom` seines Records hilft, wenn die Ankunft fehlt. null = kein Ziel einer Zweitmeinung. */
export function secondOpinionZiel(events: readonly NormalizedEvent[], handoverFrom: string | null): SecondOpinionZiel | null {
  let requestId: string | undefined;
  let fromSessionId: string | undefined;
  for (const event of events) {
    if (event.type !== "system") continue;
    const payload = event.payload;
    if (payload.kind === "session.created" && payload.technical === "second_opinion" && typeof payload.requestId === "string") requestId = payload.requestId;
    if (payload.kind === "session.second_opinion_in") {
      if (typeof payload.requestId === "string") requestId = payload.requestId;
      if (typeof payload.fromSessionId === "string") fromSessionId = payload.fromSessionId;
    }
  }
  if (requestId === undefined) return null;
  return { requestId, fromSessionId: fromSessionId ?? handoverFrom };
}

export type SecondOpinionZugEnde = { ok: true } | { ok: false; reason: string };

export interface SecondOpinionZielStand {
  /** Was der Adapter zur Isolation meldete (T117.10): true/false; undefined = keine Meldung. */
  confirmed: boolean | undefined;
  /** Der Start des Ziels scheiterte (`session.start_failed`) — der Grund. */
  startFailed: string | undefined;
  /** Das Ende des einen Zugs: sauber oder mit Grund; undefined = noch nicht beendet. */
  ende: SecondOpinionZugEnde | undefined;
  /** Bausteine der Antwort in Reihenfolge: Text oder ein Blob-Verweis `sha256:…` (K5). */
  teile: string[];
  /** Seq und Zeit des letzten Antwortteils — der Verweis der Quelle. */
  resultSeq: number | undefined;
  resultTs: string | undefined;
  /** Das letzte gelesene Seq — was dieser Stand vom Ziel gesehen hat. */
  letztesSeq: number;
}

const detail = (value: unknown, fallback: string): string => (typeof value === "string" && value.trim() ? value.slice(0, 200) : fallback);

export function secondOpinionZielStand(events: readonly NormalizedEvent[]): SecondOpinionZielStand {
  let confirmed: boolean | undefined;
  let startFailed: string | undefined;
  let ende: SecondOpinionZugEnde | undefined;
  let fehler = false;
  let resultSeq: number | undefined;
  let resultTs: string | undefined;
  let letztesSeq = 0;
  const teile: string[] = [];
  for (const event of events) {
    letztesSeq = Math.max(letztesSeq, event.seq);
    if (event.type === "assistant") {
      const text = event.payload.text;
      if (typeof text === "string" && text.length > 0) teile.push(text);
      else if (event.blobRef !== null) teile.push(event.blobRef);
      else continue;
      resultSeq = event.seq;
      resultTs = event.ts;
    } else if (event.type === "error") {
      fehler = true;
    } else if (event.type === "system") {
      const payload = event.payload;
      if (payload.kind === "session.start_failed") startFailed = detail(payload.error, "start_failed");
      else if (payload.kind === "session.turn_end") {
        if (payload.reason === "error") ende = { ok: false, reason: detail(payload.detail, "target_error") };
        else if (payload.reason === "interrupted") ende = { ok: false, reason: "target_interrupted" };
        else ende = fehler ? { ok: false, reason: "target_error" } : { ok: true };
      } else if (typeof payload.kind === "string" && payload.kind.endsWith(".isolated_review") && typeof payload.confirmed === "boolean") {
        confirmed = payload.confirmed;
      }
    }
  }
  return { confirmed, startFailed, ende, teile, resultSeq, resultTs, letztesSeq };
}
