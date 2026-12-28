/**
 * Die Chat-Fassade erkennt die Gespräche anhand der Config: derselbe Adapter und dasselbe
 * Projekt wie `chat` in `hub.config.json`. Der Hub entscheidet das beim Start — die
 * Oberfläche kann den Alltags-Block nicht setzen und keine andere Session bekommt ihn.
 */
import { resolve } from "node:path";
import type { SessionRecord } from "@ancientvoid/contracts";

/** Gestalt des `chat`-Feldes aus `hub.config.json` — nur die zwei benötigten Teile. */
export interface ChatFaceConfig {
  enabled?: boolean | undefined;
  adapter?: string | undefined;
  project?: string | undefined;
}

/** null = dieser Hub hat keinen Chat; dann bleibt jede Session beim Werkstatt-Block. */
export function chatFaceFor(chat: ChatFaceConfig | null | undefined): ((record: SessionRecord) => boolean) | undefined {
  const adapter = chat?.enabled === true ? chat.adapter?.trim() : undefined;
  const project = chat?.enabled === true ? chat.project?.trim() : undefined;
  if (!adapter || !project) return undefined;
  // Verglichen wird der aufgelöste Pfad: derselbe Ordner darf über einen Verweis oder eine andere Schreibweise angesprochen werden.
  const wanted = resolve(project);
  return (record) => record.adapter === adapter && resolve(record.project) === wanted;
}
