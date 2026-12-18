/**
 * P112 T112.95 — Spracheingabe-Verdrahtung aus wire-frame ausgegliedert (max-lines).
 */
import { createSttFeature } from "../features/stt/index.ts";
import type { SttShelf } from "../features/stt/application/ports.ts";
import { createSttApi } from "../features/stt/infrastructure/api.ts";
import { appHttp } from "../shared/session/http.ts";
import { createLocalStt, recordingSupported } from "../features/stt/infrastructure/local-stt.ts";
import { bindShelf, installFocusTracker, pasteTranscript, replaceOrPasteTranscript } from "../features/stt/infrastructure/paste-target.ts";
import { speechRecognitionSupported, startContinuousStt } from "../features/stt/infrastructure/speech.ts";
import { liesstModus, setzeModus, subscribeSttModus } from "../features/stt/infrastructure/stt-mode.ts";
import { dropRecording, getRecording, saveRecording } from "../shared/session/stt-replay.ts";
// Kürzel-Registry (bestehende Baseline-Kante).
import { registerShortcut } from "./shortcut-registry.ts";

/** Einmal aus wirePwaFrame, mit der Ablage der App. */
export function wireSttFeature(shelf: SttShelf): ReturnType<typeof createSttFeature> {
  bindShelf(shelf);
  const hub = createSttApi(appHttp);
  const local = createLocalStt(hub);
  return createSttFeature({
    engine: {
      speechRecognitionSupported,
      recordingSupported,
      startContinuousStt,
      sttStatus: local.sttStatus,
      refreshSttStatus: local.refreshSttStatus,
      createRecorder: local.createRecorder,
      transcribe: (audio) => hub.transcribe(audio),
    },
    mode: { liesstModus, setzeModus, subscribeSttModus },
    paste: { installFocusTracker, pasteTranscript, replaceOrPasteTranscript },
    replays: { saveRecording, getRecording, dropRecording },
    registerShortcut: (id, handler) => registerShortcut(id as Parameters<typeof registerShortcut>[0], handler),
  });
}
