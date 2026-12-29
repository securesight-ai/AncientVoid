import type { ChatProfileView } from "@ancientvoid/contracts";
import { archivRows, historyRows, type ChatHistoryRow, type ChatScope } from "../domain/history.ts";
import type { ChatAck, ChatApi } from "./ports.ts";

/** Wie lange das Schließen einer Sitzung warten darf, bevor die Fläche den Grund nennt. */
const SETTLE_TRIES = 6;
const SETTLE_MS = 500;

/**
 * Chat-Fassade — der Verlauf der Chat-Fläche.
 *
 * Die Liste enthält die Sitzungen **dieses Chat-Arbeitsplatzes** (das Projekt aus dem
 * Hub-Profil, ADR-0180), neueste zuerst; archivierte bleiben draußen.
 *
 * Löschen ist allein der Wunsch des Menschen in der Liste — nichts räumt hier automatisch auf.
 * Der Hub entfernt Sitzung, Verlauf und Arbeitsort. Eine laufende Sitzung lehnt er ab (409);
 * die Fläche nennt dann den Grund in Alltagssprache, statt so zu tun, als wäre etwas gelöscht.
 */
export interface HistoryStoreDeps {
  api: ChatApi;
  /** Das Hub-Profil dieser Fläche; `null` oder abgeschaltet heißt: kein Verlauf. */
  profile: () => ChatProfileView | null;
  set: (patch: { history?: ChatHistoryRow[]; archiv?: ChatHistoryRow[]; error?: { key: string; detail?: string } | null }) => void;
  /** Die offene Unterhaltung verlassen — sie ist mit der Löschung weg. */
  closeOpen(sessionId: string): Promise<void>;
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Der Filter, der eine Sitzung zu einem Gespräch dieses Chat-Arbeitsplatzes macht. */
function scopeOf(profile: ChatProfileView | null): ChatScope | null {
  return profile && profile.enabled ? { project: profile.project } : null;
}

export function createHistoryStore(deps: HistoryStoreDeps) {
  const load = async (): Promise<void> => {
    const sessions = await deps.api.sessions();
    const scope = scopeOf(deps.profile());
    deps.set({ history: historyRows(sessions, scope), archiv: archivRows(sessions, scope) });
  };

  /**
   * Ein Gespräch löschen. Der Hub entfernt eine Sitzung nur, wenn sie nicht mehr arbeitet —
   * ein Chat im Hintergrund tut das aber oft noch. Also zuerst schließen, dann löschen; das ist
   * genau der Weg, den der Hub selbst geht, und erspart dem Menschen den separaten Stopp-Knopf.
   */
  const remove = async (sessionId: string): Promise<ChatAck> => {
    let ack = await deps.api.remove(sessionId);
    if (!ack.ok && ack.status === 409) {
      await deps.api.stop(sessionId);
      for (let tryNo = 0; tryNo < SETTLE_TRIES && ack.status === 409; tryNo += 1) {
        await sleep(SETTLE_MS);
        ack = await deps.api.remove(sessionId);
      }
    }
    if (!ack.ok) {
      // Immer noch 409 = sie arbeitet: die Fläche sagt das in Alltagssprache, nicht als Zahl.
      deps.set({ error: { key: ack.status === 409 ? "chat.err_delete_running" : "chat.err_delete", detail: ack.detail } });
      return ack;
    }
    await deps.closeOpen(sessionId);
    await load();
    return ack;
  };

  return { load, remove };
}
