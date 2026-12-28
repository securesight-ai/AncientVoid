import { createHash } from "node:crypto";
import { open, readFile, realpath, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { ProgressFilePath } from "@ancientvoid/contracts";
import { t } from "./i18n/index.ts";

/**
 * ADR-0174: einen Abschnitt der Fortschrittsdatei ersetzen, ohne die Änderung einer anderen Session zu
 * verlieren. Unter einer Sperre neu gelesen, alles außerhalb des Abschnitts bleibt Byte für Byte stehen, und
 * ein vorhandener Abschnitt wird nur ersetzt, wenn der Aufrufer dessen aktuellen Stand kennt.
 */
export interface SectionUpdate {
  heading: string;
  body: string;
  /** Kennung des Stands, den der Aufrufer gelesen und eingearbeitet hat. */
  replaces?: string | undefined;
}

type SectionResult = { ok: true; text: string } | { ok: false; current: string; fingerprint: string };

const LOCK_WAIT_MS = 5_000;
const LOCK_STALE_MS = 30_000;

export const fingerprintOf = (body: string): string => createHash("sha256").update(body.trim()).digest("hex").slice(0, 8);

/** Zeilennummern der Überschriften erster und zweiter Ebene; Codeblöcke zählen nicht. */
function headings(lines: readonly string[]): number[] {
  let fence: string | null = null;
  return lines.flatMap((line, i) => {
    const mark = /^\s*(```|~~~)/.exec(line)?.[1];
    if (mark) fence = fence === null ? mark : fence === mark ? null : fence;
    return fence === null && !mark && /^#{1,2}\s/.test(line) ? [i] : [];
  });
}

export function replaceSection(text: string, { heading, body, replaces }: SectionUpdate): SectionResult {
  const section = `## ${heading}\n\n${body.trim()}\n`;
  const lines = text.split("\n");
  const marks = headings(lines);
  const start = marks.find((i) => /^##\s/.test(lines[i]!) && lines[i]!.replace(/^##\s+/, "").trim() === heading);
  if (start === undefined) return { ok: true, text: text.trim() ? `${text.replace(/\n*$/, "\n")}\n${section}` : `# Stand\n\n${section}` };
  const end = marks.find((i) => i > start) ?? lines.length;
  const current = lines.slice(start + 1, end).join("\n").trim();
  if (current === body.trim()) return { ok: true, text };
  if (replaces !== fingerprintOf(current)) return { ok: false, current, fingerprint: fingerprintOf(current) };
  const after = lines.slice(end).join("\n");
  return { ok: true, text: `${lines.slice(0, start).map((l) => `${l}\n`).join("")}${section}${after ? `\n${after}` : ""}` };
}

async function locked<T>(file: string, work: () => Promise<T>): Promise<T> {
  const lock = `${file}.lock`;
  for (const since = Date.now(); ; ) {
    try {
      await (await open(lock, "wx")).close();
      break;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
    }
    // Ein abgebrochener Aufruf räumt seine Sperre nicht weg; ein lebender braucht nur Millisekunden.
    const held = await stat(lock).catch(() => null);
    if (held && Date.now() - held.mtimeMs > LOCK_STALE_MS) await rm(lock, { force: true });
    else if (Date.now() - since > LOCK_WAIT_MS) throw new Error(t("progress_locked", { file: lock }));
    else await wait(25);
  }
  try {
    return await work();
  } finally {
    await rm(lock, { force: true });
  }
}

/** Schreibt den Abschnitt nach `path` unter `root`. Wirft mit dem aktuellen Stand, wenn der Aufrufer ihn nicht kannte. */
export async function updateProgressFile(root: string, path: string, update: SectionUpdate): Promise<void> {
  const heading = update.heading.replace(/\s+/g, " ").trim();
  if (!heading || !update.body.trim()) throw new Error(t("progress_needs_text"));
  if (headings(update.body.split("\n")).length > 0) throw new Error(t("progress_no_headings"));
  const base = await realpath(root);
  const wanted = resolve(base, ProgressFilePath.parse(path));
  const file = await realpath(wanted).catch(async () => join(await realpath(dirname(wanted)), wanted.slice(dirname(wanted).length + 1)));
  if (!file.startsWith(base + sep)) throw new Error(t("progress_outside", { path }));
  await locked(file, async () => {
    const before = await readFile(file, "utf8").catch((err: NodeJS.ErrnoException) => {
      if (err.code === "ENOENT") return "";
      throw err;
    });
    const result = replaceSection(before, { ...update, heading });
    if (!result.ok) throw new Error(t("progress_conflict", { heading, fingerprint: result.fingerprint, current: result.current }));
    if (result.text === before) return;
    const mode = (await stat(file).catch(() => null))?.mode;
    const next = `${file}.${process.pid}.tmp`;
    await writeFile(next, result.text, mode === undefined ? {} : { mode });
    await rename(next, file);
  });
}
