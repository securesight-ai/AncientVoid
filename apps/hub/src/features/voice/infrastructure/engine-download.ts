/**
 * Eine große Datei sicher laden (ADR-0195): Abgebrochenes geht an derselben Stelle weiter, ein stummer Server zählt nach 30 s als
 * Abbruch, und erst die richtige Prüfsumme macht aus der Teildatei die fertige.
 */
import { createHash } from "node:crypto";
import { createReadStream, statSync } from "node:fs";
import { open, rename, rm } from "node:fs/promises";
import { EngineError } from "../application/engine-ports.ts";
import type { EngineFile } from "../domain/engine-catalog.ts";

export interface DownloadDeps {
  fetch(url: string, init: RequestInit): Promise<Response>;
  wait(ms: number, signal: AbortSignal): Promise<void>;
  stallMs?: number;
}

const STALL_MS = 30_000;
/** Pausen zwischen Versuchen, die gar nichts brachten; jeder Fortschritt fängt von vorn an zu zählen. */
const BACKOFF_MS = [1_000, 2_000, 5_000, 10_000, 20_000, 40_000];

export const sizeOf = (path: string): number => {
  try {
    return statSync(path).size;
  } catch {
    return 0;
  }
};

const isDiskFull = (cause: unknown): boolean => ["ENOSPC", "EDQUOT", "EFBIG"].includes(String((cause as { code?: unknown } | null)?.code));

async function sha256(path: string, signal: AbortSignal): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path, { signal })) hash.update(chunk as Buffer);
  return hash.digest("hex");
}

/** Ein Anlauf: hängt an, was noch fehlt. Wirft bei Abbruch; das Geladene bleibt liegen. */
async function attempt(deps: DownloadDeps, file: EngineFile, part: string, signal: AbortSignal, progress: (bytes: number) => void): Promise<void> {
  const from = sizeOf(part);
  const stall = new AbortController();
  let timer = setTimeout(() => stall.abort(new Error("Server antwortet nicht")), deps.stallMs ?? STALL_MS);
  const alive = (): void => {
    clearTimeout(timer);
    timer = setTimeout(() => stall.abort(new Error("Server antwortet nicht")), deps.stallMs ?? STALL_MS);
  };
  try {
    const response = await deps.fetch(file.url, {
      redirect: "follow",
      signal: AbortSignal.any([signal, stall.signal]),
      headers: { "user-agent": "AncientVoid", ...(from > 0 ? { range: `bytes=${from}-` } : {}) },
    });
    if (!response.ok || !response.body) {
      await response.body?.cancel().catch(() => undefined);
      throw new Error(`HTTP ${response.status}`);
    }
    // Ohne Teilantwort schickt der Server die ganze Datei: von vorn.
    const append = from > 0 && response.status === 206;
    const out = await open(part, append ? "a" : "w");
    try {
      let bytes = append ? from : 0;
      for await (const chunk of response.body) {
        alive();
        if (bytes + chunk.length > file.bytes) throw new EngineError("checksum", `${file.name} ist größer als erwartet`);
        await out.appendFile(chunk);
        bytes += chunk.length;
        progress(bytes);
      }
    } finally {
      await out.close();
    }
  } finally {
    clearTimeout(timer);
  }
}

export async function download(deps: DownloadDeps, file: EngineFile, target: string, signal: AbortSignal, progress: (bytes: number) => void): Promise<void> {
  const part = `${target}.part`;
  let idle = 0;
  let mismatched = false;
  for (;;) {
    signal.throwIfAborted();
    const before = sizeOf(part);
    let failure: unknown = null;
    if (before < file.bytes) {
      try {
        await attempt(deps, file, part, signal, progress);
      } catch (cause) {
        signal.throwIfAborted();
        if (isDiskFull(cause)) throw new EngineError("disk", `Kein Platz für ${file.name}`);
        failure = cause;
      }
    }
    if (sizeOf(part) === file.bytes && (await sha256(part, signal)) === file.sha256) {
      await rename(part, target);
      return;
    }
    if (sizeOf(part) >= file.bytes || failure instanceof EngineError) {
      // Voll, aber falsch: einmal ganz von vorn, danach stimmt die Quelle nicht.
      await rm(part, { force: true });
      if (mismatched) throw new EngineError("checksum", `${file.name} ist beschädigt`);
      mismatched = true;
      continue;
    }
    idle = sizeOf(part) > before ? 0 : idle + 1;
    const pause = BACKOFF_MS[idle];
    if (pause === undefined) throw new EngineError("network", `${file.name}: ${failure instanceof Error ? failure.message : "Verbindung brach ab"}`);
    await deps.wait(pause, signal);
  }
}
