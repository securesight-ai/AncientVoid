/** Kopie/Auszug aus shared/local-stt.ts + shared/speech.ts (EPIC-P112 T112.72). */
import { api } from "../../../shared/session/http.ts";

export function speechRecognitionSupported(): boolean {
  const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
  return typeof w.SpeechRecognition === "function" || typeof w.webkitSpeechRecognition === "function";
}

export function recordingSupported(): boolean {
  return typeof MediaRecorder !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
}

let status: Promise<{ available: boolean; engine?: string }> | null = null;

export function sttStatus(): Promise<{ available: boolean; engine?: string }> {
  status ??= api<{ available: boolean; engine?: string }>("/api/stt").catch(() => ({ available: false }));
  return status;
}
