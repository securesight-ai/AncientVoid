import { describe, expect, it } from "vitest";
import { LiveTranscript } from "../../../src/features/voice/application/live-transcript.ts";
import { SAMPLE_RATE, SectionCutter, sectionsOf } from "../../../src/features/voice/domain/sections.ts";
import { pcmSamples, samplesOf, wavOf } from "../../../src/features/voice/domain/wav.ts";

/** Ein „Wort“ ist ein Ton, dessen Lautstärke seine Nummer trägt; so sieht der Test, welches Wort die Erkennung gehört hat. Wie echte
 *  Sprache hat er alle 250 ms ein kurzes Loch zwischen den Silben. */
const word = (n: number, seconds = 1): Int16Array => Int16Array.from({ length: seconds * SAMPLE_RATE }, (_, i) => (i % 4000 > 3400 ? 0 : (i % 2 ? 1 : -1) * n * 1000));
const quiet = (seconds: number): Int16Array => new Int16Array(seconds * SAMPLE_RATE);
const join = (...parts: Int16Array[]): Int16Array => Int16Array.from(parts.flatMap((part) => [...part]));

/** Hört die Wörter im Ton, wie es eine Erkennung täte. */
function heard(samples: Int16Array): string {
  const words: number[] = [];
  let last = 0;
  for (let i = 0; i < samples.length; i += 160) {
    const level = Math.round(Math.abs(samples[i]!) / 1000);
    if (level && level !== last) words.push(level);
    if (level) last = level;
  }
  return words.join(" ");
}

function session(recognise: (samples: Int16Array) => Promise<string> = async (samples) => heard(samples)) {
  const asked: number[] = [];
  const previews: string[] = [];
  let done: string | null = null;
  let failure: unknown = null;
  const live = new LiveTranscript({
    recognise: (samples) => { asked.push(samples.length); return recognise(samples); },
    nowMs: () => 0,
    onText: (text) => previews.push(text),
    onDone: (text) => { done = text; },
    onFailure: (cause) => { failure = cause; },
  });
  const settle = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 0); });
  return {
    live, asked, previews, settle,
    get done() { return done; },
    get failure() { return failure; },
    async speak(...parts: Int16Array[]) {
      const samples = join(...parts);
      for (let at = 0; at < samples.length; at += 1600) {
        live.push(samples.slice(at, at + 1600));
        await settle();
      }
    },
  };
}

describe("Abschnitte", () => {
  it("hält jeden Abschnitt unter 14 s und verliert mitten im Reden nichts", () => {
    const talk = join(...Array.from({ length: 40 }, (_, i) => word((i % 9) + 1)));
    const sections = sectionsOf(talk);
    expect(Math.max(...sections.map((section) => section.samples.length))).toBeLessThanOrEqual(14 * SAMPLE_RATE);
    expect(sections.reduce((sum, section) => sum + section.samples.length, 0)).toBe(talk.length);
  });

  it("lässt Stille weg, behält aber den Anlauf vor dem ersten Wort", () => {
    const sections = sectionsOf(join(quiet(10), word(3), quiet(5)));
    expect(sections).toHaveLength(1);
    expect(heard(sections[0]!.samples)).toBe("3");
    expect(sections[0]!.samples.findIndex((sample) => sample !== 0)).toBeGreaterThan(0.2 * SAMPLE_RATE);
    expect(sectionsOf(quiet(20))).toEqual([]);
  });

  it("teilt in Lärm an den Pausen und nicht am Grundgeräusch", () => {
    const noise = (samples: Int16Array): Int16Array => samples.map((sample, i) => sample + (i % 3 ? 300 : -600));
    const sections = sectionsOf(noise(join(word(6, 8), quiet(0.6), word(7, 3))));
    expect(sections.map((section) => section.samples.length > SAMPLE_RATE)).toEqual([true, true]);
  });

  it("nimmt Ton in beliebigen Häppchen", () => {
    const talk = join(word(2, 8), quiet(0.6), word(4, 2));
    const cutter = new SectionCutter();
    const parts = [];
    for (let at = 0; at < talk.length; at += 777) parts.push(...cutter.push(talk.slice(at, at + 777)));
    expect(parts.map((part) => heard(part.samples))).toEqual(["2"]);
    expect(heard(cutter.open().samples)).toBe("4");
  });
});

describe("Mitschrift", () => {
  it("zeigt den Text schon beim Sprechen und hat nach einer Pause nichts mehr zu tun", async () => {
    const run = session();
    await run.speak(word(1), word(2), quiet(0.6));
    expect(run.previews.at(-1)).toBe("1 2");
    const before = run.asked.length;
    run.live.finish();
    expect(run.done).toBe("1 2");
    expect(run.asked.length).toBe(before);
  });

  it("schreibt auch ohne Pause mit", async () => {
    const run = session();
    await run.speak(word(1), word(2), word(3), word(4), word(5));
    expect(run.previews.length).toBeGreaterThanOrEqual(1);
    expect(run.done).toBeNull();
  });

  it("hört nach dem Loslassen auch das letzte Wort noch", async () => {
    const run = session();
    await run.speak(word(1), quiet(0.6), word(2));
    run.live.finish();
    await run.settle();
    expect(run.done).toBe("1 2");
  });

  it("setzt lange Diktate ohne doppelte und ohne fehlende Wörter zusammen", async () => {
    const run = session();
    const numbers = Array.from({ length: 45 }, (_, i) => (i % 9) + 1);
    await run.speak(...numbers.flatMap((n, i) => (i % 5 === 4 ? [word(n), quiet(0.5)] : [word(n)])));
    run.live.finish();
    await run.settle();
    // Ein harter Schnitt darf ein Wort teilen; dann steht es zweimal hintereinander, nie fehlt eins.
    const collapsed = run.done!.split(" ").filter((value, i, all) => value !== all[i - 1]);
    expect(collapsed).toEqual(numbers.map(String));
  });

  it("überspringt Zwischenstände, wenn die Erkennung langsamer ist als das Sprechen", async () => {
    const open: (() => void)[] = [];
    const run = session((samples) => new Promise((resolve) => { open.push(() => resolve(heard(samples))); }));
    await run.speak(word(1), quiet(0.6), word(2), quiet(0.6), word(3), quiet(0.6));
    expect(open).toHaveLength(1);
    run.live.finish();
    while (open.length && run.done === null) { open.shift()!(); await run.settle(); }
    expect(run.done).toBe("1 2 3");
    expect(run.asked).toHaveLength(2);
  });

  it("meldet einen Ausfall einmal und schweigt nach dem Abbruch", async () => {
    const broken = session(async () => { throw new Error("weg"); });
    await broken.speak(word(1), quiet(0.6), word(2), quiet(0.6));
    expect((broken.failure as Error).message).toBe("weg");
    expect(broken.asked).toHaveLength(1);
    const stopped = session();
    stopped.live.stop();
    await stopped.speak(word(1), quiet(0.6));
    expect(stopped.previews).toEqual([]);
  });

  it("antwortet auf reine Stille mit leerem Text, ohne die Erkennung zu fragen", async () => {
    const run = session();
    await run.speak(quiet(4));
    run.live.finish();
    expect([run.done, run.asked.length]).toEqual(["", 0]);
  });
});

describe("WAV", () => {
  it("liest nur, was die Erkennung versteht", () => {
    const wav = wavOf(Int16Array.of(1, -2, 32767, -32768));
    expect([...samplesOf(wav)!]).toEqual([1, -2, 32767, -32768]);
    for (const [at, value] of [[20, 3], [22, 2], [34, 32]] as const) {
      const other = wav.slice();
      new DataView(other.buffer).setUint16(at, value, true);
      expect(samplesOf(other)).toBeNull();
    }
    const endless = wav.slice();
    new DataView(endless.buffer).setUint32(40, 0xffffffff, true);
    expect(samplesOf(endless)).toHaveLength(4);
    expect(samplesOf(new Uint8Array(10))).toBeNull();
    expect([...pcmSamples(Uint8Array.of(1, 0, 255, 255, 9))]).toEqual([1, -1]);
  });
});
