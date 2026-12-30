/** Die eigene Erkennung als laufendes Diktat (ADR-0195): sofort bereit, der Dienst startet, während schon Ton kommt. */
import { pcmSamples } from "../domain/wav.ts";
import type { SttEngine } from "./engine.ts";
import { LiveTranscript } from "./live-transcript.ts";
import type { Clock, SttStreamClient } from "./ports.ts";

export function createEngineStreamClient(deps: { engine: Pick<SttEngine, "recognise" | "warm">; clock: Clock }): SttStreamClient {
  return {
    open(target, sink) {
      let open = true;
      const live = new LiveTranscript({
        recognise: (samples) => deps.engine.recognise(samples, target.language),
        nowMs: () => deps.clock.nowMs(),
        onText: (text) => sink.preview(text),
        onDone: (text) => { open = false; sink.final(text); sink.closed(); },
        onFailure: () => { open = false; sink.failure("Die eigene Spracherkennung ist ausgefallen."); sink.closed(); },
      });
      deps.engine.warm();
      queueMicrotask(() => { if (open) sink.ready(); });
      return {
        isOpen: () => open,
        sendAudio(chunk) {
          live.push(pcmSamples(chunk));
          return true;
        },
        commit: () => live.finish(),
        close() {
          open = false;
          live.stop();
        },
      };
    },
  };
}
