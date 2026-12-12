/**
 * EPIC-P112 T112.14 — Composition-Bindung für voice-capture.
 */
import {
  createVoiceCaptureFeature,
  defaultVoiceCaptureDeps,
  type VoiceCaptureFeature,
} from "../features/voice-capture/index.ts";

export function wireVoiceCapture(): VoiceCaptureFeature {
  return createVoiceCaptureFeature(defaultVoiceCaptureDeps());
}
