import type { Http } from "../../../shared/session/http.ts";
import type { ChatReadAloudPort, ChatReadHandle } from "../application/ports.ts";
import { clipForReading } from "../domain/voice.ts";

/**
 * Chat-Fassade WP4 — Vorlesen über die bestehende Hub-Route `POST /api/tts`.
 *
 * Kein Autoplay: erst der Klick spielt. Die Hub-Auskunft `GET /api/tts` wird bei jedem
 * Klick frisch geholt, und ein fehlender Dienst kommt als ehrlicher Grund zurück (501,
 * 429, 502) statt als stiller Knopf, der nichts tut. Audio bleibt im Speicher, nie auf
 * der Platte (K5).
 */
type TtsStatusBody = { available?: boolean; engine?: string; reason?: string };

export function createChatReadAloudPort(deps: { http: Http }): ChatReadAloudPort {
  const http = deps.http;
  return {
    async status() {
      try {
        const st = await http.api<TtsStatusBody>("/api/tts");
        return {
          available: st.available === true,
          ...(typeof st.engine === "string" ? { engine: st.engine } : {}),
          ...(typeof st.reason === "string" ? { reason: st.reason } : {}),
        };
      } catch {
        return { available: false, reason: "Hub nicht erreichbar" };
      }
    },
    speak(text, onEvent): ChatReadHandle {
      const clipped = clipForReading(text);
      const audio = new Audio();
      let stopped = false;
      let url: string | null = null;
      const cleanup = (): void => {
        if (url) {
          URL.revokeObjectURL(url);
          url = null;
        }
      };
      audio.addEventListener("ended", () => {
        if (stopped) return;
        cleanup();
        onEvent({ state: "done" });
      });
      audio.addEventListener("error", () => {
        if (stopped) return;
        cleanup();
        onEvent({ state: "error", reason: "failed", detail: "Aufnahme nicht abspielbar" });
      });
      void (async () => {
        onEvent({ state: "loading" });
        try {
          const res = await http.apiResponse("/api/tts", {
            method: "POST",
            body: JSON.stringify({ text: clipped.text }),
          });
          if (!res.ok) {
            const body = (await res.json().catch(() => ({}))) as { error?: string };
            if (stopped) return;
            const reason = res.status === 501 ? "unavailable" : res.status === 429 ? "busy" : "failed";
            onEvent({ state: "error", reason, ...(typeof body.error === "string" ? { detail: body.error } : {}) });
            return;
          }
          const blob = await res.blob();
          if (stopped) return;
          url = URL.createObjectURL(blob);
          audio.src = url;
          await audio.play();
          if (stopped) {
            audio.pause();
            cleanup();
            return;
          }
          onEvent({ state: "playing", truncated: clipped.truncated });
        } catch (err) {
          if (stopped) return;
          onEvent({
            state: "error",
            reason: "failed",
            ...(err instanceof Error && err.message ? { detail: err.message } : {}),
          });
        }
      })();
      return {
        stop: () => {
          stopped = true;
          audio.pause();
          cleanup();
        },
      };
    },
  };
}

/**
 * Hub-Stimme zuerst, Geräte-Stimme als Ausweg: wo kein Sprachdienst eingerichtet ist, spricht
 * der Rechner selbst. Die Fläche merkt sich, was die letzte Auskunft gesagt hat, und schaltet
 * erst um, wenn die gewählte Stimme wirklich versagt.
 */
type SprachStand = Awaited<ReturnType<ChatReadAloudPort["status"]>>;
const OHNE_STIMME: SprachStand = { available: false, reason: "unavailable" };

export function withDeviceVoice(primary: ChatReadAloudPort, fallback: ChatReadAloudPort): ChatReadAloudPort {
  let useDevice = false;
  return {
    async status() {
      let hub: SprachStand;
      try {
        hub = await primary.status();
      } catch {
        // Die Hauptstimme meldet sich nicht: das Gerat bekommt die Chance, statt den Knopf zu sperren.
        const gerat = await fallback.status().catch(() => OHNE_STIMME);
        useDevice = gerat.available;
        return gerat;
      }
      if (hub.available) {
        useDevice = false;
        return hub;
      }
      const device = await fallback.status().catch(() => OHNE_STIMME);
      useDevice = device.available;
      return device;
    },
    speak(text, onEvent): ChatReadHandle {
      let handle: ChatReadHandle | null = null;
      let stopped = false;
      let switched = false;
      const chosen = useDevice ? fallback : primary;
      handle = chosen.speak(text, (event) => {
        if (stopped) return;
        if (event.state === "error" && event.reason === "unavailable" && !switched) {
          switched = true;
          handle = fallback.speak(text, onEvent);
          return;
        }
        onEvent(event);
      });
      return {
        stop: () => {
          stopped = true;
          handle?.stop();
        },
      };
    },
  };
}
