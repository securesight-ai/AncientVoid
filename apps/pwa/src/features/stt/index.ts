import { h, type ComponentChildren, type VNode } from "preact";
import type { SttFrame } from "./application/frame.ts";
import { SttFrameContext } from "./application/frame-context.ts";
import { createListenOnce } from "./application/listen-once.ts";
import { createListenContinuous, type ContinuousListenCallbacks, type ContinuousListening } from "./application/listen-continuous.ts";
import { createSpeechProbe, type SpeechProbe } from "./application/speech-path.ts";
import { createReplayActions, type ReplayActions } from "./application/replay.ts";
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
  /** Einen gesprochenen Satz hören, ohne ihn in ein Feld zu schreiben. */
  listenOnce: ReturnType<typeof createListenOnce>;
  /** Hören, bis selbst beendet wird — der Text kommt als Vorschau mit. */
  listenContinuous: (callbacks: ContinuousListenCallbacks) => ContinuousListening;
  /** Welche Quelle beim nächsten Draufdrücken spricht, und warum nicht, wenn keine. */
  speechProbe: () => Promise<SpeechProbe>;
  reRecognize: ReplayActions["reRecognize"];
  discardReplay: ReplayActions["discardReplay"];
  /** Setzt den Frame dieser App-Instanz für die Komponenten des Moduls darunter. */
  Provider: (props: { children?: ComponentChildren }) => VNode;
  frame: SttFrame;
}

export function createSttFeature(deps: SttFeatureDeps): SttFeature {
  const frame: SttFrame = { engine: deps.engine, mode: deps.mode, paste: deps.paste, replays: deps.replays, registerShortcut: deps.registerShortcut };
  const Provider = ({ children }: { children?: ComponentChildren }) => h(SttFrameContext.Provider, { value: frame }, children) as VNode;
  return { NyxFab, pasteTranscript: deps.paste.pasteTranscript, listenOnce: createListenOnce(frame),
    listenContinuous: createListenContinuous(frame), speechProbe: createSpeechProbe(frame), ...createReplayActions(frame), Provider, frame };
}
