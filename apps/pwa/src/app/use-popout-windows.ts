import { useEffect, useState } from "preact/hooks";
import { t } from "../shared/i18n/index.ts";
import { deskNo, readDesk, takesReturn } from "./desks/desks.ts";
import { liveDesks } from "./desks/live.ts";
import { defaultSessionRef } from "./tile-ref.ts";
import { detachTile, forgetDetached, isDetached, reattach, type TileRef } from "./workspace/tiles.ts";
import type { DropPoint } from "./windows/drag.ts";
import { targetKey, tileWindowTarget } from "./windows/protocol.ts";
import { onWindowMessage, openPopout, startWindowHub } from "./windows/windows.ts";
import type { WorkspaceLive } from "./use-workspace.ts";

/** EPIC-P34 T34.10: eigene Fenster. Der Kanal-Handler läuft über Referenzen, damit er immer den neuesten Stand sieht. */
export function usePopoutWindows(latest: WorkspaceLive) {
  const [popoutNotice, setPopoutNotice] = useState("");
  const [retryPopout, setRetryPopout] = useState<(() => void) | null>(null);
  useEffect(() => {
    /** BUG-0245: Reload sendet auch `bye` — kurz warten, ob dasselbe Ziel neu `hello` sagt, sonst `detached` wegräumen. */
    const FORGET_GRACE_MS = 1500;
    const pendingForget = new Map<string, ReturnType<typeof setTimeout>>();
    const stop = startWindowHub();
    const off = onWindowMessage((msg) => {
      if (msg.type === "hello") {
        const key = targetKey(msg.target);
        const wait = pendingForget.get(key);
        if (wait) {
          clearTimeout(wait);
          pendingForget.delete(key);
        }
      }
      if (msg.type === "bye" && msg.target?.kind === "session") {
        const target = msg.target;
        const key = targetKey(target);
        const prev = pendingForget.get(key);
        if (prev) clearTimeout(prev);
        pendingForget.set(
          key,
          setTimeout(() => {
            pendingForget.delete(key);
            const ref: TileRef = target.hostId ? { sessionId: target.sessionId, hostId: target.hostId } : { sessionId: target.sessionId };
            latest.current.changeWorkspace(forgetDetached(latest.current.ws, defaultSessionRef(ref)));
          }, FORGET_GRACE_MS),
        );
      }
      if (msg.type !== "return") return;
      if (msg.target.kind !== "session") {
        // BUG-0262: Werkzeug-/Geräte-Fenster kommen als ihre Kachel zurück — der abgelöste Ref trägt den Seiten-Inhalt.
        const ref = (latest.current.ws.detached ?? []).find((d) => {
          const target = tileWindowTarget(d);
          return target !== null && targetKey(target) === targetKey(msg.target);
        });
        if (ref) latest.current.changeWorkspace(reattach(latest.current.ws, ref));
        return;
      }
      const ref = defaultSessionRef(msg.target.hostId ? { sessionId: msg.target.sessionId, hostId: msg.target.hostId } : { sessionId: msg.target.sessionId });
      const others = liveDesks().map((desk) => ({ desk, detached: isDetached(readDesk(localStorage, desk), ref) }));
      if (takesReturn(deskNo(), isDetached(latest.current.ws, ref), others)) latest.current.changeWorkspace(reattach(latest.current.ws, ref));
    });
    return () => {
      off();
      stop();
      for (const wait of pendingForget.values()) clearTimeout(wait);
      pendingForget.clear();
    };
  }, []);
  const blockedNotice = t("app.popup_blocked");
  const popoutTile = async (index: number, drop?: DropPoint) => {
    const ref = latest.current.ws.slots[index];
    if (!ref) return;
    const target = tileWindowTarget(ref);
    // BUG-0262: Karten ohne Fensteradresse (Neu, Suche, Datei) lösen sich nicht in ein kaputtes Fenster ab.
    if (!target) return;
    const result = await openPopout(target, drop);
    if (result === "blocked") {
      // Rückfall der Ziehgeste: die Nutzeraktion kann abgelaufen sein — ein Klick auf den Knopf ist eine frische.
      noteBlocked(() => void popoutTile(index));
      return;
    }
    setPopoutNotice("");
    // BUG-0245: nur neu geöffnete Fenster lösen die Kachel — „focused“ heißt das Fenster war schon da.
    if (result === "opened") latest.current.changeWorkspace(detachTile(latest.current.ws, index));
  };
  const noteBlocked = (retry: () => void) => {
    setPopoutNotice(blockedNotice);
    setRetryPopout(() => retry);
  };
  return { noteBlocked, popoutNotice, retryPopout, popoutTile, setPopoutNotice, blockedNotice };
}
