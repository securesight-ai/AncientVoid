import { sttLocale } from "../../../shared/i18n/index.ts";
import { tStt } from "../i18n.ts";
import type { SttFrame } from "./frame.ts";
import { grund, waehlePfad } from "./mode.ts";
import type { ContinuousSttHandle, SttRecorder } from "./ports.ts";

/** Warum es keinen Text gab — für Oberflächen, die eigene Sätze dafür haben. */
export type ListenIssueCode = "denied" | "unsupported" | "unavailable" | "failed";

export interface ListenCallbacks {
  onPartial(text: string): void;
  /** Aufgehört zu hören, der Text kommt gleich. */
  onHeard(): void;
  onText(text: string): void;
  onError(message: string, code?: ListenIssueCode): void;
}
export interface Listening {
  /** Fertig gesprochen: erkennen. */
  stop(): void;
  /** Verwerfen, es kommt kein Text mehr. */
  cancel(): void;
}

/** Ein Befehl ist kurz; so lange hört die App höchstens zu. */
const MAX_MS = 15_000;

/**
 * EPIC-P128 T128.14: genau einen Satz hören, für die Befehlsleiste. Gleiche Quelle und gleiche Wahl wie das Diktat
 * (ADR-0094), aber der Text geht an den Aufrufer statt in ein Feld, und die Aufnahme wird nicht aufbewahrt.
 */
export function createListenOnce({ engine, mode }: Pick<SttFrame, "engine" | "mode">) {
  return (cb: ListenCallbacks): Listening => {
    let over = false;
    let recorder: SttRecorder | null = null;
    let browser: ContinuousSttHandle | null = null;
    let offSilence = () => {};
    const end = (tell: () => void) => {
      if (over) return;
      over = true;
      clearTimeout(limit);
      offSilence();
      tell();
    };
    const result = (text: string) => end(() => (text.trim() ? cb.onText(text.trim()) : cb.onError(tStt("stt.nothing_heard"), "failed")));
    const stopLocal = async () => {
      const rec = recorder;
      recorder = null;
      if (!rec) return;
      offSilence();
      cb.onHeard();
      try {
        result((await rec.transcribe(await rec.stop())).text);
      } catch (err) {
        void engine.refreshSttStatus().catch(() => undefined);
        end(() => cb.onError(err instanceof Error ? err.message : tStt("stt.recognition_failed"), "unavailable"));
      }
    };
    const stop = () => {
      if (browser) browser.stop();
      else void stopLocal();
    };
    const limit = setTimeout(stop, MAX_MS);

    void (async () => {
      const can = { lokalVerfuegbar: (await engine.sttStatus()).available, aufnahmeMoeglich: engine.recordingSupported(), browserFaehig: engine.speechRecognitionSupported() };
      if (over) return;
      const modus = mode.liesstModus();
      const path = waehlePfad(modus, can);
      if (path === "kein") {
        const code: ListenIssueCode = can.aufnahmeMoeglich || can.browserFaehig ? "unavailable" : "unsupported";
        return end(() => cb.onError(grund(modus, can), code));
      }
      if (path === "browser") {
        browser = engine.startContinuousStt(sttLocale(), {
          onPreview: (text) => !over && cb.onPartial(text),
          onSegment: () => { if (!over) { cb.onHeard(); browser?.stop(); } },
          onEnd: (info) => (info.reason === "fatal" ? end(() => cb.onError(info.message ?? tStt("stt.recognition_failed"), "failed")) : result(info.text)),
        });
        return;
      }
      const rec = engine.createRecorder();
      try {
        await rec.start(() => void stopLocal(), { onPartial: (text) => !over && cb.onPartial(text) });
      } catch {
        return end(() => cb.onError(tStt("stt.mic_denied"), "denied"));
      }
      if (over) return rec.cancel();
      recorder = rec;
      offSilence = engine.onSilence(rec.track(), () => void stopLocal());
    })();

    return {
      stop,
      cancel: () => end(() => {
        browser?.abort();
        recorder?.cancel();
        recorder = null;
      }),
    };
  };
}
