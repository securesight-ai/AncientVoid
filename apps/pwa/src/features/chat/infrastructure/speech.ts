import type { Http } from "../../../shared/session/http.ts";
import type { ChatListenHandle, ChatSpeechPort } from "../application/ports.ts";
import type { ChatSpeechIssue } from "../domain/voice.ts";

/**
 * Chat-Fassade WP4 — Mikrofon über die bestehende Hub-Route `POST /api/stt`.
 *
 * Einmalige Aufnahme: der Klick startet, der nächste Klick beendet und der Hub erkennt.
 * Ist keine lokale Erkennung eingerichtet (501), kommt ein ehrlicher Grund zurück statt
 * eines rohen Fehlertexts. Kein Auto-Send: der Text geht als Ereignis an die Fläche.
 */
function recordable(): boolean {
  return typeof MediaRecorder !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
}

function issueOf(err: unknown): ChatSpeechIssue {
  const name = err instanceof Error ? err.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return "denied";
  if (name === "NotFoundError" || name === "NotSupportedError") return "unsupported";
  return "failed";
}

export function createChatSpeechPort(deps: { http: Http }): ChatSpeechPort {
  const http = deps.http;
  return {
    async capability() {
      const can = recordable();
      try {
        const st = await http.api<{ available?: boolean; engine?: string }>("/api/stt");
        return {
          recordable: can,
          available: st.available === true,
          ...(typeof st.engine === "string" ? { engine: st.engine } : {}),
        };
      } catch {
        return { recordable: can, available: false };
      }
    },
    listen(onEvent): ChatListenHandle {
      let cancelled = false;
      let stopAsked = false;
      let recorder: MediaRecorder | null = null;
      let stream: MediaStream | null = null;
      let chunks: Blob[] = [];
      const release = (): void => {
        stream?.getTracks().forEach((track) => track.stop());
        stream = null;
      };
      const stop = (): void => {
        stopAsked = true;
        if (recorder && recorder.state !== "inactive") recorder.stop();
      };
      void (async () => {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: { channelCount: 1, noiseSuppression: true, echoCancellation: true },
          });
          if (cancelled) {
            release();
            return;
          }
          const mime = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4"].find((m) =>
            MediaRecorder.isTypeSupported?.(m),
          );
          recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
          chunks = [];
          recorder.ondataavailable = (e) => {
            if (e.data.size > 0) chunks.push(e.data);
          };
          recorder.onstop = () => {
            const blob = new Blob(chunks, { type: recorder?.mimeType || "audio/webm" });
            release();
            if (cancelled) return;
            onEvent({ state: "transcribing" });
            void (async () => {
              try {
                const res = await http.apiResponse("/api/stt", {
                  method: "POST",
                  headers: { "content-type": blob.type || "audio/webm" },
                  body: blob,
                });
                const body = (await res.json().catch(() => ({}))) as { text?: string };
                if (!res.ok || typeof body.text !== "string") {
                  onEvent({ state: "error", reason: res.status === 501 ? "unavailable" : "failed" });
                  return;
                }
                onEvent({ state: "text", text: body.text });
              } catch {
                onEvent({ state: "error", reason: "failed" });
              }
            })();
          };
          recorder.start(250);
          if (stopAsked) {
            recorder.stop();
            return;
          }
          onEvent({ state: "listening" });
        } catch (err) {
          release();
          onEvent({ state: "error", reason: issueOf(err) });
        }
      })();
      return {
        stop,
        cancel: () => {
          cancelled = true;
          try {
            recorder?.stop();
          } catch {
            /* schon beendet */
          }
          release();
        },
      };
    },
  };
}
