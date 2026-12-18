/** Kopie/Auszug aus shared/local-stt.ts + shared/speech.ts (EPIC-P112 T112.72). */
import type { Http } from "../../../shared/session/http.ts";

export function speechRecognitionSupported(): boolean {
  const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
  return typeof w.SpeechRecognition === "function" || typeof w.webkitSpeechRecognition === "function";
}

export function recordingSupported(): boolean {
  return typeof MediaRecorder !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
}

/** Die Auskunft über die Erkennung gehört der Instanz, nicht dem Modul (T112.127). */
export function createSttStatus({ api }: Http): () => Promise<{ available: boolean; engine?: string }> {
  let status: Promise<{ available: boolean; engine?: string }> | null = null;
  return () => (status ??= api<{ available: boolean; engine?: string }>("/api/stt").catch(() => ({ available: false })));
}
