/**
 * EPIC-P112 T112.14 — öffentliche Tür von voice-capture (D4).
 */
import { VoiceDeviceChannel } from "./application/device-channel.ts";
import type { Ids } from "./application/ids.ts";
import { cryptoIds } from "./infrastructure/crypto-ids.ts";

export type { Ids } from "./application/ids.ts";
export { VoiceDeviceChannel } from "./application/device-channel.ts";

export interface VoiceCaptureDeps {
  ids: Ids;
}

export interface VoiceCaptureFeature {
  channel: VoiceDeviceChannel;
}

export function createVoiceCaptureFeature(deps: VoiceCaptureDeps): VoiceCaptureFeature {
  return { channel: new VoiceDeviceChannel(deps.ids) };
}

export function defaultVoiceCaptureDeps(): VoiceCaptureDeps {
  return { ids: cryptoIds() };
}
