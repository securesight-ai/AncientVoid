import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createListenContinuous,
  type ContinuousListenCallbacks,
} from "../../../src/features/stt/application/listen-continuous.ts";
import type { ContinuousSttCallbacks } from "../../../src/features/stt/application/ports.ts";

/**
 * Punkt 5 (Chat-Mikrofon): Wer unmittelbar nach dem Start wieder stoppt, trifft eine Lücke —
 * die Quelle ist dann noch nicht gewählt, und der Stopp verpufft. Er muss vorgemerkt und
 * ausgeführt werden, sobald die Quelle steht.
 */
type Deps = Parameters<typeof createListenContinuous>[0];

interface Opts {
  modus?: "auto" | "lokal" | "browser";
  local?: boolean;
  browser?: boolean;
  text?: string;
  start?: () => Promise<void>;
  statusDelay?: boolean;
}

function setup({ modus = "lokal", local = true, browser = false, text = "Zeig alle Sessions", start = () => Promise.resolve(), statusDelay = false }: Opts = {}) {
  let resolveStatus: () => void = () => {};
  const recorder = {
    start: vi.fn(start),
    stop: vi.fn(async () => new Blob()),
    track: () => undefined,
    cancel: vi.fn(),
    transcribe: vi.fn(async () => ({ text, engine: "whisper", k6Ms: 1, serverMs: 1 })),
  };
  const handle = { stop: vi.fn(), abort: vi.fn() };
  let spoken: ContinuousSttCallbacks | null = null;
  const listening = createListenContinuous({
    engine: {
      sttStatus: () =>
        statusDelay
          ? new Promise((resolve) => {
              resolveStatus = () => resolve({ available: local });
            })
          : Promise.resolve({ available: local }),
      refreshSttStatus: async () => ({ available: local }),
      recordingSupported: () => true,
      speechRecognitionSupported: () => browser,
      createRecorder: () => recorder,
      startContinuousStt: (_: string, cb: ContinuousSttCallbacks) => {
        spoken = cb;
        return handle;
      },
    },
    mode: { liesstModus: () => modus },
  } as unknown as Deps);
  const ende: Parameters<ContinuousListenCallbacks["onEnd"]>[0][] = [];
  const cb: ContinuousListenCallbacks = {
    onPreview: () => undefined,
    onSegment: () => undefined,
    onEnd: (info) => ende.push(info),
  };
  return {
    handle,
    recorder,
    ende,
    spoken: () => spoken!,
    statusFertig: () => resolveStatus(),
    zuhoeren: listening(cb),
  };
}

const tick = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("Kontinuierlich hören — Stopp während des Starts", () => {
  it("beendet den lokalen Weg auch, bevor die Quelle steht", async () => {
    let freigegeben: () => void = () => {};
    const s = setup({ start: () => new Promise<void>((r) => { freigegeben = r; }) });
    s.zuhoeren.stop();
    await tick();
    freigegeben();
    await tick();
    expect(s.recorder.stop).toHaveBeenCalledTimes(1);
    expect(s.ende.at(-1)).toMatchObject({ reason: "stopped", text: "Zeig alle Sessions" });
  });

  it("beendet den Browser-Weg auch, bevor die Quelle steht", async () => {
    const s = setup({ modus: "auto", local: false, browser: true, statusDelay: true });
    s.zuhoeren.stop();
    await tick();
    s.statusFertig();
    await tick();
    expect(s.handle.stop).toHaveBeenCalledTimes(1);
  });

  it("normales Stopp gibt den verstandenen Text zurück", async () => {
    const s = setup();
    await tick();
    s.zuhoeren.stop();
    await tick();
    expect(s.ende.at(-1)).toMatchObject({ reason: "stopped", heard: true, text: "Zeig alle Sessions" });
  });
});
