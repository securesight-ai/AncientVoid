import { SNIPPET_MARK_CLOSE, SNIPPET_MARK_OPEN, type HubSearchStatus, type SessionTextHit, type TranscriptRole } from "@ancientvoid/contracts";

/** Rollen → Katalogschlüssel. Eigene Worte für die Unterhaltung: „Frage“ und
 * „Antwort“, nicht das technische `user`/`assistant` des Eventvertrags. */
export const ROLE_KEYS = {
  user: "search.role_question",
  assistant: "search.role_answer",
  thinking: "search.role_thinking",
  tool: "search.role_tool",
  system: "search.role_system",
} as const satisfies Record<TranscriptRole, string>;

/** Reihenfolge der Chips ist fest — eine Leiste, die je nach Suche umspringt,
 * lässt sich nicht bedienen. */
export const ROLE_ORDER: readonly TranscriptRole[] = ["user", "assistant", "thinking", "tool", "system"];

/** Standard: die Unterhaltung. Denk- und Werkzeugmassen sind opt-in — sie
 * füllen sonst jede Liste, weil sie in einem Zug am zahlreichsten sind. */
export const DEFAULT_ROLES: readonly TranscriptRole[] = ["user", "assistant"];

/** Rollen zu- oder abschalten. Eine Leiste ohne einzigen aktiven Chip ist keine
 * Suche: der letzte Chip bleibt stehen (sonst schickt die Oberfläche eine leere
 * Rollenauswahl, die der Hub still mit seiner Standardwahl füllt). */
export function toggleRole(roles: readonly TranscriptRole[], role: TranscriptRole): TranscriptRole[] {
  if (!roles.includes(role)) return ROLE_ORDER.filter((r) => roles.includes(r) || r === role);
  if (roles.length === 1) return [...roles];
  return roles.filter((r) => r !== role);
}

/** Facetten, die Treffer haben, aber abgeschaltet sind. Ohne diese Zahl
 * behauptet eine leere Ergebnisliste, der Hub wisse nichts — dabei liegen die
 * Funde in Denk- und Werkzeugspuren, die standardmäßig aus sind. */
export function hiddenFacetRoles(
  facets: readonly { role: TranscriptRole; count: number }[],
  roles: readonly TranscriptRole[],
): { roles: TranscriptRole[]; count: number } {
  const off = facets.filter((f) => f.count > 0 && !roles.includes(f.role));
  return { roles: off.map((f) => f.role), count: off.reduce((sum, f) => sum + f.count, 0) };
}

/** Zeile für einen Hub-Rechner in der Ergebnisliste: der Staat heißt immer
 * „dieser Rechner hat mitgemacht / nicht mitgemacht“, nie eine leere Liste. */
export function hubStatusLine(status: HubSearchStatus): { key: `search.${string}`; params: Record<string, string | number> } {
  const label = status.label || status.hostId;
  switch (status.state) {
    case "ok":
      return { key: "search.hub_ok", params: { label, sessions: status.sessions, docs: status.docs } };
    case "offline":
      return { key: "search.hub_offline", params: { label } };
    case "denied":
      return { key: "search.hub_denied", params: { label } };
    case "unsupported":
      return { key: "search.hub_unsupported", params: { label } };
    case "skipped":
      return { key: "search.hub_skipped", params: { label } };
    default:
      return { key: "search.hub_error", params: { label, note: status.note ?? "" } };
  }
}

export interface SnippetPiece {
  text: string;
  hit: boolean;
}

/** Snippet in Text- und Fundstücke zerlegen (ungerade Indizes = Funde). */
export function splitSnippet(snippet: string): SnippetPiece[] {
  const parts = snippet.split(/[\u0002\u0003]/);
  const marked = snippet.includes(SNIPPET_MARK_OPEN) && snippet.includes(SNIPPET_MARK_CLOSE);
  if (!marked) return [{ text: snippet, hit: false }];
  return parts
    .filter((piece, i) => piece.length > 0 || (i > 0 && i < parts.length - 1))
    .map((text, i) => ({ text, hit: i % 2 === 1 }));
}

export interface HitGroup {
  sessionId: string;
  title: string;
  project: string;
  archived: boolean;
  total: number;
  hits: SessionTextHit[];
  /** Fund aus einem anderen Hub-Rechner: Rechnername und dessen URL. Ohne diese
   * Felder führt der „Sitzung öffnen“-Knopf ins Leere — die Sitzung wohnt dort. */
  hub?: string;
  hubUrl?: string;
}

/** hoch N pro Sitzung, Rest einklappbar — eine Sitzung, die zwanzig Mal
 * denselben Begriff streift, darf nicht die halbe Ergebnisliste füllen. */
const GROUP_VISIBLE = 3;

/** Funde nach Sitzung gruppieren, in der Reihenfolge ihrer besten Fundstelle. */
export function groupHits(hits: readonly SessionTextHit[], limit = GROUP_VISIBLE): HitGroup[] {
  const order: HitGroup[] = [];
  const byId = new Map<string, HitGroup>();
  for (const hit of hits) {
    let group = byId.get(hit.sessionId);
    if (!group) {
      group = {
        sessionId: hit.sessionId,
        title: hit.sessionTitle ?? "",
        project: hit.project,
        archived: hit.archived,
        total: hit.sessionHits,
        hits: [],
        ...(hit.hub ? { hub: hit.hub } : {}),
        ...(hit.hubUrl ? { hubUrl: hit.hubUrl } : {}),
      };
      byId.set(hit.sessionId, group);
      order.push(group);
    }
    if (group.hits.length < limit) group.hits.push(hit);
  }
  return order;
}
