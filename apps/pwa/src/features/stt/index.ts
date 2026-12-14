import { resetStt, wireStt, type SttFrame } from "./application/frame.ts";
import { discardReplay, reRecognize } from "./application/replay.ts";
import { NyxFab } from "./presentation/NyxFab.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface SttFeatureDeps {
  engine: SttFrame["engine"];
  mode: SttFrame["mode"];
  paste: SttFrame["paste"];
  replays: SttFrame["replays"];
  registerShortcut: SttFrame["registerShortcut"];
}

export interface SttFeature {
  NyxFab: typeof NyxFab;
  pasteTranscript: SttFrame["paste"]["pasteTranscript"];
  reRecognize: typeof reRecognize;
  discardReplay: typeof discardReplay;
}

export function createSttFeature(deps: SttFeatureDeps): SttFeature {
  resetStt();
  wireStt({ engine: deps.engine, mode: deps.mode, paste: deps.paste, replays: deps.replays, registerShortcut: deps.registerShortcut });
  return { NyxFab, pasteTranscript: deps.paste.pasteTranscript, reRecognize, discardReplay };
}
