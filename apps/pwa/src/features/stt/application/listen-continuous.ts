import { sttLocale } from "../../../shared/i18n/index.ts";
import { tStt } from "../i18n.ts";
import type { SttFrame } from "./frame.ts";
import { grund, waehlePfad } from "./mode.ts";
import type { ContinuousSttHandle, SttRecorder } from "./ports.ts";

export interface ContinuousListenCallbacks {
  /** Was bisher verstanden ist — die abgeschlossenen Stücke und der noch laufende Rest. */
  onPreview(text: string): void;
  /** Ein abgeschlossenes Stück. */
  onSegment?(text: string): void;
  /** Zu Ende. `heard` sagt, ob überhaupt etwas angekommen ist. */
  onEnd(info: { reason: "stopped" | "fatal" | "restarted-out" | "no-source"; message?: string; heard: boolean; text: string }): void;
}

export interface ContinuousListening {
  /** Wie von Hand beendet: ausstehende Stücke werden noch übernommen. */
  stop(): void;
  /** Abbrechen, es kommt kein Text mehr. */
  cancel(): void;
}

/**
 * Hören, bis die Person selbst stoppt — für Oberflächen, die mitschreiben wollen (der Chat).
 *
 * Dieselbe Quelle und dieselbe Quellenwahl wie das Diktat (ADR-0094). Anders als das
 * Einzel-Satz-Hören der Befehlsleiste gibt es hier kein Zeitlimit und kein Ende beim ersten
 * Stück: ein Zuhören, das von selbst abbricht, war der Beschwerdegrund. Der Browser-Weg bleibt
 * an (Chrome startet intern neu, die Handler halten die Stücke fest); der lokale Weg endet,
 * wenn der Knopf gedrückt wird.
 */
export function createListenContinuous({ engine, mode }: Pick<SttFrame, "engine" | "mode">) {
  return (cb: ContinuousListenCallbacks): ContinuousListening => {
    let over = false;
    let browser: ContinuousSttHandle | null = null;
    let recorder: SttRecorder | null = null;
    // Ein Stopp noch vor der Quellenwahl darf nicht verpuffen: vorgemerkt und ausgeführt,
    // sobald die Quelle steht (sehr schnelles Drücken am Handy traf bisher eine Lücke).
    let stopWanted = false;
    const end = (info: { reason: "stopped" | "fatal" | "restarted-out" | "no-source"; message?: string; heard: boolean; text: string }): void => {
      if (over) return;
      over = true;
      cb.onEnd(info);
    };
    const stopLocal = async (): Promise<void> => {
      const rec = recorder;
      recorder = null;
      if (!rec) return;
      try {
        const transcript = await rec.transcribe(await rec.stop());
        end({ reason: "stopped", heard: transcript.text.trim() !== "", text: transcript.text.trim() });
      } catch (err) {
        void engine.refreshSttStatus().catch(() => undefined);
        end({ reason: "fatal", message: err instanceof Error ? err.message : tStt("stt.recognition_failed"), heard: false, text: "" });
      }
    };
    void (async () => {
      const can = {
        lokalVerfuegbar: (await engine.sttStatus().catch(() => ({ available: false }))).available === true,
        aufnahmeMoeglich: engine.recordingSupported(),
        browserFaehig: engine.speechRecognitionSupported(),
      };
      if (over) return;
      const path = waehlePfad(mode.liesstModus(), can);
      if (path === "kein") return end({ reason: "no-source", message: grund(mode.liesstModus(), can), heard: false, text: "" });
      if (path === "browser") {
        browser = engine.startContinuousStt(sttLocale(), {
          onPreview: (text) => { if (!over) cb.onPreview(text); },
          onSegment: (text) => { if (!over) cb.onSegment?.(text); },
          onEnd: (info) => end({ ...info }),
        });
        if (stopWanted) browser.stop();
        return;
      }
      const rec = engine.createRecorder();
      try {
        await rec.start(() => void stopLocal(), { onPartial: (text) => { if (!over) cb.onPreview(text); } });
      } catch {
        return end({ reason: "fatal", message: tStt("stt.mic_denied"), heard: false, text: "" });
      }
      if (over) return rec.cancel();
      recorder = rec;
      if (stopWanted) void stopLocal();
    })();
    return {
      stop: () => {
        if (browser) browser.stop();
        else if (recorder) void stopLocal();
        else stopWanted = true;
      },
      cancel: () => {
        browser?.abort();
        recorder?.cancel();
        recorder = null;
        end({ reason: "stopped", heard: false, text: "" });
      },
    };
  };
}
