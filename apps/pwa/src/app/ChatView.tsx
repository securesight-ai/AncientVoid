import { useEffect, useState } from "preact/hooks";
import { ChatNotice, ChatSurface, type ChatFeature } from "../features/chat/index.ts";
import { tChat } from "../features/chat/i18n.ts";
import type { ChatProfileClient } from "../features/chat/application/ports.ts";
import { chatHash } from "./route.ts";
import { rememberClassicHash } from "./wire-chat.ts";

/**
 * Chat-Fassade WP2 — der Anteil der App-Hülle an der Chat-Fläche.
 *
 * Aus `main.tsx` ausgelagert (Größenlimit der Datei, und der Chat ist dort nur ein Zweig
 * unter vielen): hier lebt der einzige Zustand, den die Hülle braucht — weiß der Hub einen
 * Chat an? — und die Entscheidung, was die Adresse `#/chat` zeigt.
 */
export type ChatStatus = "unbekannt" | "an" | "aus";

/** So lange nach einem gescheiterten Abruf mit der Wiederholung gewartet wird. */
const ERNEUT_NACH_MS = 2000;

/**
 * Ob der Hub einen Chat anbietet — der eine Zustand, an dem alle Einstiege hängen (Kopfzeile,
 * Seitenleiste, Kachel). Erst fragen, wenn der Hub angemeldet ist (`ready`); vorher wäre 401
 * fälschlich „kein Chat“.
 *
 * Scheitert der Abruf, bleibt es bei „unbekannt“ und er wird wiederholt: einmal nach kurzer
 * Zeit, sonst so oft das Fenster oder das Netz zurückkehren. Als „aus“ festgehalten, blieben
 * die Einstiege bis zum Neuladen weg (BUG-0515).
 */
export function useChatStatus(profile: ChatProfileClient, ready: boolean): ChatStatus {
  const [status, setStatus] = useState<ChatStatus>("unbekannt");
  useEffect(() => {
    if (!ready) return;
    let aktiv = true;
    let offen = true;
    let wartend: ReturnType<typeof setTimeout> | undefined;
    // `erneut`: nach diesem Versuch darf noch einer von selbst folgen.
    const laden = async (erneut: boolean): Promise<void> => {
      clearTimeout(wartend);
      try {
        const profil = await profile.profile();
        if (!aktiv) return;
        offen = false;
        setStatus(profil === null ? "aus" : "an");
      } catch {
        if (aktiv && erneut) wartend = setTimeout(() => void laden(false), ERNEUT_NACH_MS);
      }
    };
    const beiRueckkehr = (): void => {
      if (offen && document.visibilityState === "visible") void laden(true);
    };
    window.addEventListener("focus", beiRueckkehr);
    window.addEventListener("online", beiRueckkehr);
    document.addEventListener("visibilitychange", beiRueckkehr);
    void laden(true);
    return () => {
      aktiv = false;
      clearTimeout(wartend);
      window.removeEventListener("focus", beiRueckkehr);
      window.removeEventListener("online", beiRueckkehr);
      document.removeEventListener("visibilitychange", beiRueckkehr);
    };
    // `profile` ist der einmal verdrahtete Client der App; nur `ready` löst aus.
  }, [ready]);
  return status;
}

/**
 * Der Chat-Anteil der Hülle in einem Hook: die Rückkehr-Adresse (jede Adresse außerhalb des
 * Chats) und der Umschalter. `route` dient nur als Auslöser.
 */
export function useChatSurface(feature: ChatFeature, route: { view: string }, ready: boolean): { chatStatus: ChatStatus; chatEntry: { onOpen: () => void } | null } {
  const status = useChatStatus(feature.frame.profile, ready);
  useEffect(() => {
    rememberClassicHash(location.hash);
  }, [route]);
  const chatEntry = status === "an" ? { onOpen: () => { location.hash = chatHash(); } } : null;
  return { chatStatus: status, chatEntry };
}

/** Was `#/chat` zeigt: die Fläche, der Hinweis während das Profil lädt, oder der Hinweis ohne Chat. */
export function ChatView({ status, sessionId, seq }: { status: ChatStatus; sessionId: string | null; seq: number | null }) {
  if (status === "an") return <ChatSurface sessionId={sessionId} seq={seq} />;
  // Ohne Chat zeigt dieselbe Fläche einen ehrlichen Hinweis statt einer leeren Eingabe —
  // und der Kopf bleibt der Weg zurück in die klassische Oberfläche.
  return <ChatNotice message={tChat(status === "aus" ? "chat.off" : "chat.loading")} />;
}
