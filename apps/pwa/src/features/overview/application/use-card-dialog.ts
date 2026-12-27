import { useState } from "preact/hooks";
import type { OverviewSession } from "./ports.ts";

export interface CardDialog {
  kind: "handover" | "lead";
  session: OverviewSession;
}

/**
 * BUG-0465: der aus einer Karte geöffnete Dialog (Übergabe, Hier weiterarbeiten). Er liegt über den Gruppen und
 * überlebt damit Umsortieren, Filtern und Ansichtswechsel. Fehlt die Session in der Liste (etwa weil ihr Rechner
 * kurz weg ist), gilt ihr letzter Stand; erst wenn sie hier gelöscht wurde, schließt er.
 */
export function useCardDialog(sessions: OverviewSession[], deleted: ReadonlySet<string>, keyOf: (s: OverviewSession) => string) {
  const [opened, setOpened] = useState<CardDialog | null>(null);
  const key = opened && keyOf(opened.session);
  const current = sessions.find((s) => keyOf(s) === key);
  return {
    cardDialog: opened === null || deleted.has(key!) ? null : { kind: opened.kind, session: current ?? opened.session },
    openCardDialog: (kind: CardDialog["kind"], session: OverviewSession) => setOpened({ kind, session }),
    closeCardDialog: () => setOpened(null),
  };
}
