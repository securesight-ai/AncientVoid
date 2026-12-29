/**
 * EPIC-P132 §3.4: was in den Lernorten steht — reine Regeln über den Dateitext, ohne Dateisystem und ohne Uhr.
 * „Geprüft“ ist ein Versuch erst mit Ergebnis und Beleg; Platzhalter (`TODO`, `<…>`) und die Vorlage im Kommentar zählen nicht.
 */
import type { ProjectMemoryDecision, ProjectMemoryExperiment, ProjectMemoryGap } from "@ancientvoid/contracts";

const RESULT = /^\s*-\s*\*\*(?:Result|Ergebnis):\*\*(.*)$/i;
const EVIDENCE = /^\s*-\s*\*\*(?:Evidence|Beleg):\*\*(.*)$/i;
const ATTEMPT = /^-\s*V\d+\b/;

const filled = (rest: string | undefined): boolean => {
  const text = (rest ?? "").trim();
  return text !== "" && !/^TODO\b/i.test(text) && !/^<[^>]*>$/.test(text);
};

const field = (front: string, name: string): string => front.match(new RegExp(`^${name}:[ \\t]*(.*)$`, "m"))?.[1]?.trim() ?? "";

/** `sim/P0001-*.md`: Frontmatter für Kennung, Titel und Status; Versuche als `- V<n>`-Blöcke. */
export function parseExperiment(file: string, text: string, at: string | null): ProjectMemoryExperiment {
  const front = text.match(/^---\n([\s\S]*?)\n---/)?.[1] ?? "";
  const body = text.replace(/<!--[\s\S]*?-->/g, "");
  let attempts = 0;
  let checked = 0;
  let result = false;
  let evidence = false;
  const close = (): void => {
    if (result && evidence) checked += 1;
    result = false;
    evidence = false;
  };
  for (const line of body.split("\n")) {
    if (ATTEMPT.test(line)) {
      if (attempts > 0) close();
      attempts += 1;
      continue;
    }
    if (attempts === 0) continue;
    const r = line.match(RESULT);
    if (r) result = filled(r[1]);
    const e = line.match(EVIDENCE);
    if (e) evidence = filled(e[1]);
  }
  if (attempts > 0) close();
  const id = field(front, "id") || (file.match(/^(P\d+)/)?.[1] ?? file);
  return { id, title: field(front, "title") || file, status: field(front, "status") || "open", at, attempts, checked };
}

/** `NNNN-*.md`: Nummer aus dem Namen, Titel aus der ersten Überschrift, Status aus `Status:` oder `- **Status:**`. */
export function parseDecision(file: string, text: string, at: string | null): ProjectMemoryDecision {
  const id = file.match(/^(\d+)/)?.[1] ?? file;
  const heading = text.match(/^#\s+(.+)$/m)?.[1]?.trim() ?? file;
  // „# ADR-0153 — Regeln“ oder „# 0176: Zugang“: die Nummer steht schon in `id`.
  const title = heading.replace(/^(?:ADR[- ]?)?\d+\s*(?:[:—–-]\s*)?/i, "") || heading;
  const raw = text.match(/^\s*(?:-\s*)?\*{0,2}Status:?\*{0,2}:?\s*(.+)$/im)?.[1] ?? "";
  return { id, title, status: raw.split(/\s+[·(]|,/)[0]?.trim() ?? "", at };
}

export interface GapInput {
  experiments: readonly ProjectMemoryExperiment[];
  decisions: readonly ProjectMemoryDecision[];
  statusAt: string | null;
  statusExists: boolean;
  indexAt: string | null;
}

const newest = (items: readonly { at: string | null }[]): string | null =>
  items.reduce<string | null>((max, item) => (item.at !== null && (max === null || item.at > max) ? item.at : max), null);

/** Jüngste Akte oder Entscheidung. */
export const newestOf = (input: Pick<GapInput, "experiments" | "decisions">): string | null =>
  newest([{ at: newest(input.experiments) }, { at: newest(input.decisions) }]);

/** EPIC-P132 §3.4: jede Lücke erscheint genau dann, wenn ihre Bedingung zutrifft (AC-P132-7). */
export function memoryGaps(input: GapInput): ProjectMemoryGap[] {
  const gaps: ProjectMemoryGap[] = [];
  for (const item of input.experiments) {
    if (item.attempts > item.checked) gaps.push({ kind: "attempt_without_result", ref: item.id });
    if (item.attempts === 0 && item.status === "open") gaps.push({ kind: "open_without_attempt", ref: item.id });
  }
  const latestExperiment = newest(input.experiments);
  if (latestExperiment !== null && (input.indexAt === null || input.indexAt < latestExperiment)) gaps.push({ kind: "index_stale" });
  const latest = newestOf(input);
  if (!input.statusExists) {
    if (latest !== null) gaps.push({ kind: "no_status" });
  } else if (latest !== null && input.statusAt !== null && input.statusAt < latest) gaps.push({ kind: "status_stale" });
  return gaps;
}
