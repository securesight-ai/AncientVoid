import { connectTail } from "../../../shared/session/ws.ts";
import { getToken } from "../../../shared/session/token.ts";
import type { ChatEvent } from "../domain/transcript.ts";
import type { ChatTailPort } from "../application/ports.ts";

/**
 * Chat-Fassade WP3 — die lebende Leitung einer Sitzung.
 *
 * Sie ist ein dünner Adapter um die bestehende WebSocket-Regel (`shared/session/ws.ts`):
 * Lücken werden dort bereits erkannt und über die Events-Route nachgeholt. Die Chat-Fläche
 * bekommt fertige Ereignisse und den Verbindungszustand — sie baut selbst kein Protokoll.
 */
interface ChatTailDeps {
  /** Der Hub, an dem die Fläche hängt; im Browser die eigene Herkunft. */
  origin: () => string;
  token: () => string;
}

/** So oft höchstens informiert die Leitung die Fläche — nicht pro Ereignis. */
const FLUSH_MS = 80;

function createChatTail(deps: ChatTailDeps): ChatTailPort {
  const origin = deps.origin;
  const token = deps.token;

  return {
    open(sessionId, handlers) {
      const batch = new Map<number, ChatEvent>();
      let timer: ReturnType<typeof setTimeout> | null = null;

      const flush = (): void => {
        if (timer !== null) {
          clearTimeout(timer);
          timer = null;
        }
        if (batch.size === 0) return;
        const events = [...batch.values()];
        batch.clear();
        handlers.onEvents(events);
      };

      const connection = connectTail({
        url: origin(),
        token: token(),
        sessionId,
        onEvents: (events) => {
          for (const event of events) batch.set(event.seq, event as ChatEvent);
          if (timer === null) timer = setTimeout(flush, FLUSH_MS);
        },
        onState: (state) => handlers.onState?.(state),
      });

      return () => {
        if (timer !== null) clearTimeout(timer);
        batch.clear();
        connection.close();
      };
    },
  };
}

/** Die Leitung der laufenden App. */
export const chatTail = createChatTail({
  origin: () => (typeof window === "undefined" ? "http://127.0.0.1" : window.location.origin),
  token: () => getToken(),
});
