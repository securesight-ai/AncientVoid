import type { ChatReadAloudPort, ChatReadHandle } from "../application/ports.ts";
import { clipForReading } from "../domain/voice.ts";

/**
 * Chat-Fassade — Vorlesen mit der Stimme des Geräts.
 *
 * Der Hub hat nur dann eine Stimme, wenn ein Sprachdienst eingerichtet ist. Wo keiner
 * eingerichtet ist, liest der Browser selbst: dieselbe Taste, keine Anfrage nach außen,
 * nichts zu installieren. Der Assistent der Fläche weiß nicht, welche Stimme der Rechner
 * hat — deshalb meldet dieser Zweig nur zurück, ob er überhaupt sprechen kann.
 */
interface UtteranceLike {
  text: string;
  onend: (() => void) | null;
  onerror: (() => void) | null;
}

interface SpeechLike {
  speak(utterance: UtteranceLike): void;
  cancel(): void;
  /** Manche Geräte melden fehlende Stimmen erst beim Sprechen; ein leerer Stand ist ehrlich. */
  getVoices?(): unknown[];
}

function deviceSpeech(): SpeechLike | null {
  const synth = (globalThis as { speechSynthesis?: unknown }).speechSynthesis;
  return typeof synth === "object" && synth !== null ? (synth as SpeechLike) : null;
}

export function createBrowserVoicePort(): ChatReadAloudPort {
  return {
    async status() {
      const synth = deviceSpeech();
      if (synth === null) return { available: false, reason: "Dieses Gerät hat keine Stimme" };
      const voices = synth.getVoices?.();
      if (Array.isArray(voices) && voices.length === 0) return { available: false, reason: "Dieses Gerät hat keine Stimme" };
      return { available: true, engine: "Gerät" };
    },
    speak(text, onEvent): ChatReadHandle {
      const synth = deviceSpeech();
      if (synth === null) {
        onEvent({ state: "error", reason: "unavailable", detail: "Dieses Gerät hat keine Stimme" });
        return { stop: () => undefined };
      }
      const clipped = clipForReading(text);
      const utterance: UtteranceLike = { text: clipped.text, onend: null, onerror: null };
      let settled = false;
      utterance.onend = () => {
        if (settled) return;
        settled = true;
        onEvent({ state: "done" });
      };
      utterance.onerror = () => {
        if (settled) return;
        settled = true;
        onEvent({ state: "error", reason: "failed", detail: "Die Stimme des Geräts konnte nicht sprechen" });
      };
      onEvent({ state: "loading" });
      try {
        synth.speak(utterance);
        onEvent({ state: "playing", truncated: clipped.truncated });
      } catch {
        onEvent({ state: "error", reason: "failed", detail: "Die Stimme des Geräts konnte nicht sprechen" });
      }
      return {
        stop: () => {
          settled = true;
          synth.cancel();
        },
      };
    },
  };
}
