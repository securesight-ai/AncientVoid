import type { Intent } from "./intent.ts";

/**
 * EPIC-P128 T128.14: kurze Sätze für das, was nur die App zeigt — Fenster, Layout, Liste, nächste Frage, Seiten. Sie gelten
 * nur als ganzer Satz: „Fenster zwei“ wählt ein Fenster, „öffne die Terminal-Session“ bleibt eine Session.
 */
const NUMBERS: Record<string, string> = {
  "1": "1", eins: "1", one: "1", "2": "2", zwei: "2", zwo: "2", two: "2", "3": "3", drei: "3", three: "3", "4": "4", vier: "4", four: "4",
};
const PAGES: Record<string, string> = {
  terminal: "terminal", notizen: "vault", notes: "vault", automationen: "automationen", automations: "automationen", statistik: "statistics",
  statistics: "statistics", swarms: "swarms", entwuerfe: "mockups", mockups: "mockups",
};
const OPEN = "(?:oeffne|zeig|zeige|geh zu|gehe zu|geh zum|wechsle zu|open|show|go to)(?: mir| me)? ";
const TILE = /^(?:(?:geh|gehe|wechsle|spring|waehle|nimm|go|switch|select) )?(?:zu |in |auf |to )?(?:fenster|kachel|window|tile) (\S+)$/;
const LAYOUT = /^(?:(?:wechsle|zeig|switch|show) )?(?:das |the |to the )?(?:naechste|naechstes|anderes|next|other) layout$|^layout wechseln$|^(?:switch|change) layout$/;
const QUESTION = new RegExp(`^(?:${OPEN}|geh zur )?(?:die |the )?(?:naechsten?|next) (?:offenen? |open )?(?:frage|freigabe|anfrage|question|approval|request)$`);
const DESK = /^(?:oeffne |open )?(?:einen |a )?(?:weiteren|weiterer|neuen|neuer|zweiten|another|new|second) (?:bildschirm|screen)(?: oeffnen)?$/;
const LIST = /^(?:die |the )?(?:session ?)?liste (ausblenden|einklappen|einblenden|ausklappen|zeigen)$|^(?:blende|klappe) (?:die )?(?:session ?)?liste (aus|ein)$|^(hide|show) (?:the )?(?:session )?list$/;
const PAGE = new RegExp(`^(?:${OPEN})?(?:das |die |the )?(\\S+)$`);

/** `t` ist schon klein geschrieben und ohne Umlaute. */
export function parseAppPhrase(t: string): Intent | null {
  const s = t.replace(/[.,!?„“"]/g, "").replace(/\b(?:bitte|please)\b/g, "").replace(/\s+/g, " ").trim();
  const tile = NUMBERS[TILE.exec(s)?.[1] ?? ""];
  if (tile) return { op: "tile.focus", slots: { tile } };
  if (LAYOUT.test(s)) return { op: "layout.next", slots: {} };
  if (QUESTION.test(s)) return { op: "question.next", slots: {} };
  if (DESK.test(s)) return { op: "desk.open", slots: {} };
  const list = LIST.exec(s);
  if (list) {
    // „Klappe die Liste ein“ versteckt sie, „blende die Liste ein“ zeigt sie.
    const word = list[1] ?? list[3] ?? (s.startsWith("klappe") ? (list[2] === "ein" ? "einklappen" : "ausklappen") : list[2] === "ein" ? "einblenden" : "ausblenden");
    return { op: "list.show", slots: { on: ["ausblenden", "einklappen", "hide"].includes(word) ? "false" : "true" } };
  }
  const page = PAGES[PAGE.exec(s)?.[1] ?? ""];
  return page ? { op: "nav.open", slots: { page } } : null;
}
