/**
 * EPIC-P131 T131.3 (ADR-0184): `hubctl inferenz sonde` — stellt die lesenden Fragen des festen
 * Fragekatalogs an einen Inferenz-Endpunkt und bewertet die Rohform mit der einen Bewertung aus dem
 * Vertrag. Für den Menschen vor dem Adapterbau: Was kann diese Engine? Was fehlt, und warum?
 *
 *   hubctl inferenz sonde --url <basis> [--schluessel-datei <pfad>] [--json] [--frist-ms 4000]
 *
 * Nur Lesen: `usage_strom` braucht eine Anfrage an die Engine und wird hier nie gestellt — sie fällt
 * beim Bereitwerden eines Modells im Pool an. Schlüssel nur als Dateireferenz (ADR-0011), nie gedruckt.
 */
import type { Writable } from "node:stream";
import { bewerte, SONDE_FRAGEN, sondiere, type SondeHolen } from "@ancientvoid/contracts";
import { t } from "./i18n/index.ts";

export interface InferenzIo {
  out: Writable;
  err: Writable;
  env: NodeJS.ProcessEnv;
  /** Der Abruf; Tests reichen hier ihren eigenen. Standard: `fetch` mit Frist. */
  hol?: SondeHolen;
  /** Für den Standard-Abruf; Tests reichen hier ihre Attrappe. */
  fetch?: typeof fetch;
  /** Liest die Schlüsseldatei (ADR-0011); Tests reichen hier ihren eigenen. */
  readKey?: (file: string) => Promise<string | null>;
}

const VALUES = ["--url", "--schluessel-datei", "--frist-ms"] as const;
const FLAGS = ["--json"] as const;
const FRIST_DEFAULT = 4_000;

/** Expandiert `~` im Pfad der Schlüsseldatei; die Datei selbst liest `io.readKey`. */
const expandHome = (file: string, env: NodeJS.ProcessEnv): string => (env.HOME ? file.replace(/^~(?=\/)/, env.HOME) : file);

/** Returns the exit code: 0 erreichbar, 3 nichts beantwortet, 2 Aufruf falsch. */
export async function inferenzCommand(args: string[], io: InferenzIo = { out: process.stdout, err: process.stderr, env: process.env }): Promise<number> {
  const fail = (message: string): number => {
    io.err.write(`${message}\n`);
    return 2;
  };
  if (args[0] !== "sonde") return fail(t("usage_inferenz"));

  const given = new Map<string, string>();
  const flags = new Set<string>();
  for (let i = 1; i < args.length; i++) {
    const option = args[i]!;
    if ((FLAGS as readonly string[]).includes(option)) {
      flags.add(option);
      continue;
    }
    if (!(VALUES as readonly string[]).includes(option)) return fail(t("usage_inferenz"));
    const value = args[i + 1];
    if (value === undefined || value.startsWith("--")) return fail(t("usage_inferenz"));
    given.set(option, value);
    i++;
  }
  const url = given.get("--url");
  if (!url) return fail(t("usage_inferenz"));
  const fristMs = Number(given.get("--frist-ms") ?? FRIST_DEFAULT);
  if (!Number.isInteger(fristMs) || fristMs < 100 || fristMs > 60_000) return fail(t("inferenz_frist"));

  let schluessel: string | null = null;
  const schluesselDatei = given.get("--schluessel-datei");
  if (schluesselDatei) {
    schluessel = ((await (io.readKey ?? standardReadKey)(expandHome(schluesselDatei, io.env)))?.trim() ?? "") || null;
    if (!schluessel) return fail(t("inferenz_schluessel_leer", { datei: schluesselDatei }));
  }

  const hol: SondeHolen = io.hol ?? standardHol(io.fetch ?? fetch, schluessel, fristMs);
  const roh = await sondiere(hol, url);
  const faehigkeiten = bewerte(roh);

  if (flags.has("--json")) {
    io.out.write(`${JSON.stringify({ roh, faehigkeiten })}\n`);
  } else {
    const zeit = new Date().toISOString().slice(0, 16).replace("T", " ");
    io.out.write(`${t("inferenz_titel", { url, zeit })}\n`);
    io.out.write(`${t("inferenz_kopf")}\n`);
    for (const frage of SONDE_FRAGEN) {
      const r = roh.find((x) => x.frage === frage)!;
      const status = r.status == null ? t("inferenz_keine_antwort") : String(r.status);
      const rechts = r.detail ?? (r.felder.length ? r.felder.slice(0, 5).join(", ") + (r.felder.length > 5 ? ` (+${r.felder.length - 5})` : "") : "");
      io.out.write(`${frage.padEnd(13)} ${status.padEnd(14)} ${r.form.padEnd(11)} ${String(r.bytes ?? "—").padStart(5)}  ${rechts}\n`);
    }
    io.out.write("\n");
    const f = faehigkeiten.features;
    const ja = (v: boolean): string => (v ? t("inferenz_ja") : t("inferenz_nein"));
    io.out.write(`${t("inferenz_faehigkeiten", { perRequest: ja(f.perRequest), hardware: ja(f.hardware), history: ja(f.history), totals: ja(f.totals) })}\n`);
    io.out.write(`${t("inferenz_hinweise")}\n`);
    for (const h of faehigkeiten.hinweise) io.out.write(`  - ${h}\n`);
  }

  // Erreichbar heißt: mindestens eine lesende Frage hat eine Antwort bekommen (Status, egal welcher).
  if (!roh.some((r) => r.status != null && r.frage !== "usage_strom")) {
    io.err.write(`${t("inferenz_unerreichbar", { url })}\n`);
    return 3;
  }
  return 0;
}

async function standardReadKey(file: string): Promise<string | null> {
  const { readFile } = await import("node:fs/promises");
  return readFile(file, "utf8").catch(() => null);
}

/** `fetch` mit Frist und ohne Umleitungen; eine fehlende Antwort ist `status: null`, kein Wurf. */
function standardHol(fetchImpl: typeof fetch, schluessel: string | null, fristMs: number): SondeHolen {
  return async (url, accept) => {
    const headers: Record<string, string> = { accept };
    if (schluessel) headers.authorization = `Bearer ${schluessel}`;
    const res = await fetchImpl(url, { headers, redirect: "error", signal: AbortSignal.timeout(fristMs) }).catch(() => null);
    if (!res) return { status: null, text: "" };
    return { status: res.status, text: await res.text().catch(() => "") };
  };
}
