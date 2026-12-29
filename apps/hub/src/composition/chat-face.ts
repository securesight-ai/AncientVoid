/**
 * Die Chat-Fassade erkennt die Gespräche am Projekt aus `chat` in `hub.config.json` — nicht am Harness (ADR-0180).
 * Wechselt ein Chat zu pi, Claude oder OpenCode, bleibt er ein Chat. Der Hub entscheidet das, die Oberfläche kann den
 * Alltags-Block nicht setzen.
 */
import { resolve } from "node:path";
import type { SessionRecord } from "@ancientvoid/contracts";

/** Gestalt des `chat`-Feldes aus `hub.config.json` — nur die benötigten Teile. */
export interface ChatFaceConfig {
  enabled?: boolean | undefined;
  project?: string | undefined;
}

/** undefined = dieser Hub hat keinen Chat; dann bleibt jede Session beim Werkstatt-Block. */
export function chatFaceFor(chat: ChatFaceConfig | null | undefined): ((record: SessionRecord) => boolean) | undefined {
  const project = chat?.enabled === true ? chat.project?.trim() : undefined;
  if (!project) return undefined;
  // Verglichen wird der aufgelöste Pfad: derselbe Ordner darf über einen Verweis oder eine andere Schreibweise angesprochen werden.
  const wanted = resolve(project);
  return (record) => resolve(record.project) === wanted;
}
