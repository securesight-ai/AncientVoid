/**
 * P112 T112.95 — Spracheingabe-Verdrahtung aus wire-frame ausgegliedert (max-lines).
 */
import { createSttFeature } from "../features/stt/index.ts";
import type { SttShelf } from "../features/stt/application/ports.ts";
import { hubApi } from "../features/stt/infrastructure/api.ts";
import { LocalRecorder, recordingSupported, refreshSttStatus, sttStatus } from "../features/stt/infrastructure/local-stt.ts";
import { bindShelf, installFocusTracker, pasteTranscript, replaceOrPasteTranscript } from "../features/stt/infrastructure/paste-target.ts";
import { speechRecognitionSupported, startContinuousStt } from "../features/stt/infrastructure/speech.ts";
import { liesstModus, setzeModus, subscribeSttModus } from "../features/stt/infrastructure/stt-mode.ts";
import { dropRecording, getRecording, saveRecording } from "../shared/session/stt-replay.ts";
// Kürzel-Registry über session-deps (bestehende Baseline-Kante).
import { registerShortcut } from "../features/session/session-deps.ts";

/** Einmal aus wirePwaFrame, mit der Ablage der App. */
export function wireSttFeature(shelf: SttShelf): ReturnType<typeof createSttFeature> {
  bindShelf(shelf);
  return createSttFeature({
    engine: {
      speechRecognitionSupported,
      recordingSupported,
      startContinuousStt,
      sttStatus,
      refreshSttStatus,
      createRecorder: () => new LocalRecorder(),
      transcribe: (audio) => hubApi.transcribe(audio),
    },
    mode: { liesstModus, setzeModus, subscribeSttModus },
    paste: { installFocusTracker, pasteTranscript, replaceOrPasteTranscript },
    replays: { saveRecording, getRecording, dropRecording },
    registerShortcut: (id, handler) => registerShortcut(id as Parameters<typeof registerShortcut>[0], handler),
  });
}
