import { z } from "zod";

export const VoiceCaptureRequestId = z.uuid();
export const VoiceCapturePresenceSchema = z.strictObject({
  form: z.enum(["pc", "phone"]),
  visible: z.boolean(),
});

export const VoiceCaptureCommandSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("voice.capture_requested"),
    requestId: VoiceCaptureRequestId,
    source: z.string().min(1).max(64),
  }),
  z.strictObject({ type: z.literal("voice.capture_stop"), requestId: VoiceCaptureRequestId }),
]);

const base = { type: z.literal("voice.capture_state"), requestId: VoiceCaptureRequestId };
export const VoiceCaptureStateSchema = z.discriminatedUnion("state", [
  z.strictObject({ ...base, state: z.literal("listening") }),
  z.strictObject({ ...base, state: z.literal("inserted"), field: z.string().min(1).max(80) }),
  z.strictObject({ ...base, state: z.literal("clipboard") }),
  z.strictObject({
    ...base,
    state: z.literal("failed"),
    reason: z.enum(["offline", "background", "permission", "timeout", "busy", "unavailable"]),
  }),
]);

export type VoiceCapturePresence = z.infer<typeof VoiceCapturePresenceSchema>;
export type VoiceCaptureCommand = z.infer<typeof VoiceCaptureCommandSchema>;
export type VoiceCaptureState = z.infer<typeof VoiceCaptureStateSchema>;
