/**
 * Teilt laufenden Ton an Sprechpausen in Abschnitte (ADR-0195). Die Erkennung nimmt höchstens rund 30 s auf einmal, und ihre Dauer
 * wächst mit der Länge: 14 s Ton brauchen rund 1,5 s, 28 s schon 3,6 s (P0074). Kurze Abschnitte halten das Warten nach dem Loslassen
 * klein, zu kurze kosten Wörter. Ton: 16 kHz, mono, 16 Bit. Innerhalb eines Abschnitts fällt nichts weg, denn bei Lärm sehen leise
 * Wörter wie Pausen aus.
 */
export const SAMPLE_RATE = 16_000;
const FRAME = SAMPLE_RATE / 50; // 20 ms
const framesOf = (ms: number): number => Math.round(ms / 20);

/** Leiser ist es nie Sprache, auch im stillen Zimmer nicht. */
const QUIET_RMS = 60;
/** Sprache hebt sich vom Grundgeräusch ab, sonst zählt der Lärm dahinter als Reden. */
const OVER_NOISE = 2.2;
/** Der leiseste Moment dieser Zeit gilt als Grundgeräusch. */
const NOISE_WINDOW = framesOf(4000);
/** Wer sofort losredet, gäbe sonst sein erstes Wort als Grundgeräusch vor. Bis genug Ton da ist, gilt ein üblicher Raum. */
const SETTLED = framesOf(1500);
const USUAL_NOISE = 150;
/** Vor dem ersten lauten Moment beginnt das Wort schon („f“, „s“). */
const LEAD = framesOf(400);
const LONG_SILENCE = framesOf(1600);
/** Weniger ist ein Klicken oder Atmen. */
const MIN_SPEECH = framesOf(160);
/** Ab dieser Pause lohnt eine neue Fassung der Vorschau. */
const PAUSE = framesOf(400);

/** Je länger der Abschnitt, desto kürzer darf die Lücke sein, an der er endet. */
const pauseFor = (frames: number): number => (frames < framesOf(7000) ? framesOf(1600) : frames < framesOf(11_000) ? framesOf(420) : framesOf(200));
/** Ganz ohne Lücke (Lärm, Dauerreden) fällt der Schnitt auf die leiseste Stelle der letzten Sekunden. */
const FORCE_AT = framesOf(14_000);
const FORCE_LOOK_BACK = framesOf(4000);

export interface Section {
  samples: Int16Array;
  /** Bis hierher (in Abtastwerten) reicht das Gesprochene; 0 = nur Stille oder ein Klicken. */
  speechEnd: number;
  /** Gerade ist eine Sprechpause. */
  pause: boolean;
  /** Mitten im Reden geteilt: Was danach kam, gehört schon zum nächsten Abschnitt. */
  forced: boolean;
}

interface Frame {
  samples: Int16Array;
  level: number;
  speech: boolean;
}

function rms(samples: Int16Array): number {
  let sum = 0;
  for (const sample of samples) sum += sample * sample;
  return Math.sqrt(sum / samples.length);
}

function concat(parts: readonly Int16Array[]): Int16Array {
  const out = new Int16Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

function sectionOf(frames: readonly Frame[], silence: number, forced = false): Section {
  const enough = frames.filter((frame) => frame.speech).length >= MIN_SPEECH;
  return {
    samples: concat(frames.map((frame) => frame.samples)),
    speechEnd: enough ? (frames.findLastIndex((frame) => frame.speech) + 1) * FRAME : 0,
    pause: silence >= PAUSE,
    forced,
  };
}

export class SectionCutter {
  private rest: Int16Array = new Int16Array(0);
  private levels: number[] = [];
  private frames: Frame[] = [];
  private silence = 0;

  /** Nimmt Ton entgegen und gibt zurück, welche Abschnitte damit fertig sind (meist keiner). Stille ohne Sprache fällt weg. */
  push(chunk: Int16Array): Section[] {
    const samples = concat([this.rest, chunk]);
    const done: Section[] = [];
    let at = 0;
    for (; at + FRAME <= samples.length; at += FRAME) {
      const section = this.frame(samples.slice(at, at + FRAME));
      if (section && section.speechEnd > 0) done.push(section);
    }
    this.rest = samples.slice(at);
    return done;
  }

  /** Der laufende Abschnitt, so weit er ist. */
  open(): Section {
    return sectionOf(this.frames, this.silence);
  }

  private frame(samples: Int16Array): Section | null {
    const level = rms(samples);
    this.levels.push(level);
    if (this.levels.length > NOISE_WINDOW) this.levels.shift();
    const noise = Math.min(...this.levels, this.levels.length < SETTLED ? USUAL_NOISE : Infinity);
    const speech = level > Math.max(QUIET_RMS, noise * OVER_NOISE);
    this.frames.push({ samples, level, speech });
    this.silence = speech ? 0 : this.silence + 1;
    const length = this.frames.length;
    if (this.silence === length) return length >= LONG_SILENCE ? this.cut(length - LEAD) : null;
    if (this.silence >= pauseFor(length)) return this.cut(length - Math.min(LEAD, this.silence >> 1));
    if (length < FORCE_AT) return null;
    const from = length - FORCE_LOOK_BACK;
    return this.cut(this.frames.slice(from).reduce((best, one, i, all) => (one.level <= all[best]!.level ? i : best), 0) + from, true);
  }

  private cut(end: number, forced = false): Section {
    const section = sectionOf(this.frames.slice(0, end), 0, forced);
    this.frames = this.frames.slice(end);
    this.silence = Math.min(this.silence, this.frames.length);
    return section;
  }
}

/** Eine fertige Aufnahme in Abschnitten. */
export function sectionsOf(samples: Int16Array): Section[] {
  const cutter = new SectionCutter();
  const done = cutter.push(samples);
  const last = cutter.open();
  return last.speechEnd > 0 ? [...done, last] : done;
}
