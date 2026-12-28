import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createListenOnce, type ListenCallbacks } from "../../../src/features/stt/application/listen-once.ts";
import type { ContinuousSttCallbacks } from "../../../src/features/stt/application/ports.ts";
import { speechEnd } from "../../../src/features/stt/infrastructure/silence.ts";

/** EPIC-P128 T128.14: ein gesprochener Befehl, mit gestellter Erkennung. */
type Deps = Parameters<typeof createListenOnce>[0];

function setup({ modus = "auto" as "auto" | "lokal" | "browser", local = true, browser = true, text = " Zeig alle Sessions ", start = () => Promise.resolve() } = {}) {
  const log: string[] = [];
  let silence = () => {};
  let spoken: ContinuousSttCallbacks | null = null;
  const recorder = {
    start: vi.fn(start), stop: vi.fn(async () => new Blob()), track: () => undefined, cancel: vi.fn(),
    transcribe: vi.fn(async () => ({ text, engine: "whisper", k6Ms: 1, serverMs: 1 })),
  };
  const handle = { stop: vi.fn(), abort: vi.fn() };
  const offSilence = vi.fn();
  const listen = createListenOnce({
    engine: {
      sttStatus: async () => ({ available: local }), refreshSttStatus: async () => ({ available: local }),
      recordingSupported: () => true, speechRecognitionSupported: () => browser,
      createRecorder: () => recorder,
      onSilence: (_: unknown, done: () => void) => { silence = done; return offSilence; },
      startContinuousStt: (_: string, cb: ContinuousSttCallbacks) => { spoken = cb; return handle; },
    },
    mode: { liesstModus: () => modus },
  } as unknown as Deps);
  const cb: ListenCallbacks = {
    onPartial: (t) => log.push(`teil:${t}`), onHeard: () => log.push("gehört"),
    onText: (t) => log.push(`text:${t}`), onError: (m) => log.push(`fehler:${m}`),
  };
  return { listening: listen(cb), log, recorder, handle, offSilence, silence: () => silence(), spoken: () => spoken! };
}
const tick = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("Einen Satz hören", () => {
  it("Stille beendet die Aufnahme, der Text kommt genau einmal", async () => {
    const s = setup();
    await tick();
    s.silence();
    s.silence();
    s.listening.stop();
    await tick();
    expect(s.log).toEqual(["gehört", "text:Zeig alle Sessions"]);
    expect(s.offSilence).toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(s.recorder.stop).toHaveBeenCalledOnce();
  });

  it("hört spätestens nach 15 Sekunden auf", async () => {
    const s = setup();
    await vi.advanceTimersByTimeAsync(14_900);
    expect(s.log).toEqual([]);
    await vi.advanceTimersByTimeAsync(200);
    expect(s.log).toEqual(["gehört", "text:Zeig alle Sessions"]);
  });

  it("verworfen heißt: nichts kommt mehr, auch wenn das Mikrofon erst danach aufgeht", async () => {
    const s = setup();
    s.listening.cancel();
    await tick();
    expect(s.recorder.start).not.toHaveBeenCalled();

    let open = () => {};
    const late = setup({ start: () => new Promise<void>((r) => { open = r; }) });
    await tick();
    late.listening.cancel();
    open();
    await tick();
    expect(late.recorder.cancel).toHaveBeenCalledOnce();
    expect([...s.log, ...late.log]).toEqual([]);
  });

  it("nichts verstanden und kein Mikrofon sind Fehler, kein leerer Befehl", async () => {
    const silent = setup({ text: "  " });
    await tick();
    silent.silence();
    await tick();
    expect(silent.log.at(-1)).toMatch(/^fehler:./);
    const denied = setup({ start: () => Promise.reject(new Error("nein")) });
    await tick();
    expect(denied.log).toEqual([expect.stringMatching(/^fehler:./)]);
  });

  it("„nur lokal“ weicht nie in die Browser-Erkennung aus", async () => {
    const s = setup({ modus: "lokal", local: false });
    await tick();
    expect(s.spoken()).toBeNull();
    expect(s.log).toEqual([expect.stringMatching(/^fehler:./)]);
  });

  it("Browser-Erkennung: nach dem ersten Satz ist Schluss", async () => {
    const s = setup({ modus: "browser" });
    await tick();
    s.spoken().onPreview?.("Zeig");
    s.spoken().onSegment("Zeig alle Sessions");
    expect(s.handle.stop).toHaveBeenCalledOnce();
    s.spoken().onEnd({ reason: "stopped", text: "Zeig alle Sessions" } as never);
    expect(s.log).toEqual(["teil:Zeig", "gehört", "text:Zeig alle Sessions"]);
  });
});

describe("Satzende aus der Lautstärke", () => {
  const run = (levels: number[]) => {
    const ended = speechEnd();
    return levels.findIndex((l) => ended(l));
  };
  const of = (level: number, ticks: number) => Array.from({ length: ticks }, () => level);

  it("1,1 s nach dem letzten Wort, eine kurze Pause zählt nicht", () => {
    expect(run([...of(0.003, 5), ...of(0.1, 10), ...of(0.003, 5), ...of(0.1, 5), ...of(0.003, 20)])).toBe(35);
  });
  it("ohne Worte nie, auch nicht nach einem einzelnen Klick", () => {
    expect(run([...of(0.003, 50), 0.2, ...of(0.003, 100)])).toBe(-1);
  });
  it("lautes Grundrauschen gilt nicht als Sprechen, wenn es vorher da war", () => {
    expect(run([0.01, ...of(0.02, 100)])).toBe(-1);
  });
});
