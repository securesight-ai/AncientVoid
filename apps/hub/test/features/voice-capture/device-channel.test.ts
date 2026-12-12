import { describe, expect, it } from "vitest";
import { VoiceCaptureCommandSchema, VoiceCaptureStateSchema } from "@ancientvoid/contracts";
import { VoiceDeviceChannel } from "../../../src/features/voice-capture/application/device-channel.ts";
import type { Ids } from "../../../src/features/voice-capture/application/ids.ts";

function testIds(seq = ["req-1", "req-2", "req-3", "req-4", "req-5", "req-6", "req-7"]): Ids {
  let i = 0;
  return { newId: () => seq[i++] ?? `req-${i}` };
}

describe("P108 voice device channel", () => {
  it("chooses the latest visible PC of the same account and keeps responses bound to it", () => {
    const channel = new VoiceDeviceChannel(testIds());
    const requested: unknown[] = [];
    const other: unknown[] = [];
    const kiosk = { account: "owner", id: "phone" };
    const pc = { account: "owner", id: "desktop" };
    const stranger = { account: "stranger", id: "their-desktop" };
    const desktop = channel.register(pc, { form: "pc", visible: true }, 50, (cmd) => { requested.push(cmd); return true; });
    channel.register({ account: "owner", id: "background" }, { form: "pc", visible: false }, 61, () => false);
    const foreign = channel.register(stranger, { form: "pc", visible: true }, 62, (cmd) => { other.push(cmd); return true; });
    const result = channel.start(kiosk, "Kiosk", 70);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.reason);
    const id = result.requestId;
    expect(requested).toEqual([{ type: "voice.capture_requested", requestId: id, source: "Kiosk" }]);
    expect(other).toEqual([]);
    expect(foreign.report({ type: "voice.capture_state", requestId: id, state: "listening" }, 80)).toBe(false);
    expect(desktop.report({ type: "voice.capture_state", requestId: id, state: "listening" }, 80)).toBe(true);
    expect(channel.stop({ account: "owner", id: "other-phone" }, id, 90)).toBe(false);
    expect(channel.stop(kiosk, id, 90)).toBe(true);
    expect(requested.at(-1)).toEqual({ type: "voice.capture_stop", requestId: id });
    expect(desktop.report({ type: "voice.capture_state", requestId: id, state: "clipboard" }, 100)).toBe(true);
    expect(channel.state(kiosk, id, 101)?.state).toBe("clipboard");
  });

  it("reports background, disconnect and timeout without replay", () => {
    const channel = new VoiceDeviceChannel(testIds());
    const kiosk = { account: "owner", id: "phone" };
    const pc = { account: "owner", id: "desktop" };
    expect(channel.start(kiosk, "Kiosk", 0)).toEqual({ ok: false, reason: "offline" });
    const close = channel.register(pc, { form: "pc", visible: false }, 50, () => true);
    expect(channel.start(kiosk, "Kiosk", 100)).toEqual({ ok: false, reason: "background" });
    close.close();
    const ready = channel.register(pc, { form: "pc", visible: true }, 300, () => true);
    const start = channel.start(kiosk, "Kiosk", 300);
    expect(start.ok).toBe(true);
    if (!start.ok) throw new Error(start.reason);
    expect(channel.state(kiosk, start.requestId, 15_300)?.state).toBe("failed");
    ready.close();
    const desktop = channel.register(pc, { form: "pc", visible: true }, 16_000, () => true);
    expect(desktop.report({ type: "voice.capture_state", requestId: start.requestId, state: "listening" }, 16_000)).toBe(false);
  });
  it("limits starts per authenticated device and recovers after the minute", () => {
    const channel = new VoiceDeviceChannel(testIds());
    const device = { account: "owner", id: "phone" };
    for (let attempt = 0; attempt < 6; attempt += 1) {
      expect(channel.start(device, "Kiosk", attempt)).toEqual({ ok: false, reason: "offline" });
    }
    expect(channel.start(device, "Kiosk", 10)).toEqual({ ok: false, reason: "rate_limited" });
    expect(channel.start(device, "Kiosk", 60_005)).toEqual({ ok: false, reason: "offline" });
  });

  it("keeps audio and transcripts out of the capture channel", () => {
    const requestId = "bda6a367-6774-47b6-aa5d-49b840e8c1f3";
    const command = { type: "voice.capture_requested", requestId, source: "Kiosk" };
    expect(VoiceCaptureCommandSchema.safeParse(command).success).toBe(true);
    expect(VoiceCaptureCommandSchema.safeParse({ ...command, audio: "data" }).success).toBe(false);
    expect(VoiceCaptureStateSchema.safeParse({ type: "voice.capture_state", requestId, state: "clipboard", text: "Diktat" }).success).toBe(false);
    expect(Buffer.byteLength(JSON.stringify(command))).toBeLessThan(4096);
  });

});
