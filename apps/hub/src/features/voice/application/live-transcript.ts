/**
 * Mitschrift eines laufenden Diktats (ADR-0195): Der offene Abschnitt wird in Pausen und alle paar Sekunden neu erkannt, damit der
 * Text schon beim Sprechen dasteht und sich mit mehr Zusammenhang verbessert. Hat die letzte Erkennung nach dem letzten Wort noch
 * alles gehört, gilt ihr Text, und nach dem Loslassen bleibt nichts zu tun.
 */
import { SectionCutter, type Section } from "../domain/sections.ts";

export interface LiveTranscriptDeps {
  recognise(samples: Int16Array): Promise<string>;
  nowMs(): number;
  /** Der ganze bisherige Text; er ersetzt die vorige Vorschau. */
  onText(text: string): void;
  onDone(text: string): void;
  onFailure(cause: unknown): void;
}

/** So viel neuer Ton lohnt mitten im Satz eine neue Vorschau. */
const PREVIEW_EVERY_SAMPLES = 2.5 * 16_000;

interface Job extends Section {
  /** Endgültig erkannt; bis dahin zeigt die Vorschau `draft`. */
  text: string | null;
  draft: string;
}

const joinText = (parts: readonly string[]): string => parts.filter(Boolean).join(" ");

export class LiveTranscript {
  private readonly deps: LiveTranscriptDeps;
  private readonly cutter = new SectionCutter();
  /** Abgeschlossene Abschnitte in Reihenfolge; der letzte Eintrag ist nie der offene. */
  private readonly closed: Job[] = [];
  private preview: { text: string; heard: number } | null = null;
  private lastTookMs = 0;
  private busy = false;
  private finishing = false;
  private over = false;

  constructor(deps: LiveTranscriptDeps) {
    this.deps = deps;
  }

  push(samples: Int16Array): void {
    if (this.over || this.finishing) return;
    for (const section of this.cutter.push(samples)) this.close(section);
    this.pump();
  }

  finish(): void {
    if (this.over || this.finishing) return;
    this.finishing = true;
    const last = this.cutter.open();
    if (last.speechEnd > 0) this.close(last);
    this.pump();
  }

  stop(): void {
    this.over = true;
  }

  private close(section: Section): void {
    const job: Job = { ...section, text: null, draft: "" };
    this.closed.push(job);
    if (this.preview) this.settle(job, this.preview.text, this.preview.heard);
    this.preview = null;
  }

  /** Ein Text gilt, sobald die Erkennung dahinter bis zum letzten Wort gereicht hat, aber nicht in den nächsten Abschnitt hinein. */
  private settle(job: Job, text: string, heard: number): void {
    job.draft = text;
    if (heard >= job.speechEnd && !(job.forced && heard > job.samples.length)) job.text = text;
  }

  private pump(): void {
    if (this.busy || this.over) return;
    const waiting = this.closed.find((job) => job.text === null);
    if (waiting) return this.run(waiting.samples, (text) => { waiting.text = text; });
    if (this.finishing) {
      this.over = true;
      return this.deps.onDone(joinText(this.closed.map((job) => job.text ?? "")));
    }
    const open = this.cutter.open();
    const heard = this.preview?.heard ?? 0;
    const fresh = open.samples.length - heard;
    // Auf langsamen Rechnern rückt die Vorschau auseinander, damit sie höchstens die halbe Zeit rechnet.
    const enough = fresh >= Math.max(PREVIEW_EVERY_SAMPLES, this.lastTookMs * 16 * 2);
    if (open.speechEnd <= heard || !(open.pause || enough)) return;
    const before = this.closed.length;
    this.run(open.samples, (text) => {
      // Endete der Abschnitt inzwischen, gehört der Text dem ersten, der seitdem dazukam.
      const owner = this.closed[before];
      if (owner) this.settle(owner, text, open.samples.length);
      else this.preview = { text, heard: open.samples.length };
    });
  }

  private run(samples: Int16Array, use: (text: string) => void): void {
    this.busy = true;
    const from = this.deps.nowMs();
    this.deps.recognise(samples).then(
      (text) => {
        this.busy = false;
        if (this.over) return;
        this.lastTookMs = this.deps.nowMs() - from;
        use(text);
        this.deps.onText(joinText([...this.closed.map((job) => job.text ?? job.draft), this.preview?.text ?? ""]));
        this.pump();
      },
      (cause: unknown) => {
        this.busy = false;
        if (this.over) return;
        this.over = true;
        this.deps.onFailure(cause);
      },
    );
  }
}
