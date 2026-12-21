/**
 * EPIC-P112 T112.144: öffentliche Typen von voice — was die Tür zurückgibt und die Routen lesen.
 */
import type { TtsStatusResponse } from "@ancientvoid/contracts";
import type { TtsSpeechTarget } from "../domain/tts.ts";
import type { TtsSettings, VoiceIo } from "./ports.ts";

export type TtsSpeech = { ok: true; wav: Buffer } | { ok: false; reason: "queue-full" } | { ok: false; reason: "upstream"; detail: string };

export interface TtsUseCases {
  status(): Promise<TtsStatusResponse>;
  speak(text: string, target: TtsSpeechTarget): Promise<TtsSpeech>;
}

export interface VoiceFeature {
  /** STT liest seine I/O noch selbst aus presentation — der zweite Schritt von T112.144. */
  io: VoiceIo;
  tts(settings: TtsSettings): TtsUseCases;
}
