/**
 * Ablage der eigenen Spracherkennung unter `<dataDir>/voice-engine` (ADR-0195): Wunsch, Dateien, entpacktes Programm. `engine.json`
 * entsteht zuletzt und in einem Schritt; ohne sie gilt nichts als eingerichtet.
 */
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { rename, rm, statfs } from "node:fs/promises";
import { basename, join } from "node:path";
import { promisify } from "node:util";
import { EngineError, type EngineFiles, type InstalledEngine } from "../application/engine-ports.ts";
import { neededBytes, type EngineFile, type EnginePlan } from "../domain/engine-catalog.ts";
import { download, sizeOf, type DownloadDeps } from "./engine-download.ts";

const run = promisify(execFile);
const PROGRAM = process.platform === "win32" ? "llama-server.exe" : "llama-server";

export interface EngineFilesDeps extends DownloadDeps {
  /** `<dataDir>/voice-engine` */
  dir: string;
  freeBytes?: (dir: string) => Promise<number>;
}

function readJson(path: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(readFileSync(path, "utf8"));
    return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function writeJson(path: string, value: unknown): void {
  writeFileSync(`${path}.neu`, JSON.stringify(value), { mode: 0o600 });
  renameSync(`${path}.neu`, path);
}

/** Je nach System liegt das Programm im Archiv oben oder in einem Ordner darunter. */
function findProgram(dir: string): string | null {
  const inside = readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => join(dir, entry.name));
  return [dir, ...inside].map((folder) => join(folder, PROGRAM)).find(existsSync) ?? null;
}

export function createEngineFiles(deps: EngineFilesDeps): EngineFiles {
  const { dir } = deps;
  const wish = join(dir, "install.json");
  const record = join(dir, "engine.json");
  const freeBytes = deps.freeBytes ?? (async (path) => { const stat = await statfs(path); return stat.bavail * stat.bsize; });
  let active: Promise<unknown> = Promise.resolve();

  const pathOf = (file: EngineFile): string => join(dir, file.name);
  const loaded = (file: EngineFile): number => (sizeOf(pathOf(file)) === file.bytes ? file.bytes : Math.min(file.bytes, sizeOf(`${pathOf(file)}.part`)));
  const allFiles = (plan: EnginePlan): EngineFile[] => [plan.files.program, plan.files.model, plan.files.projector];
  const doneBytes = (plan: EnginePlan): number => allFiles(plan).reduce((sum, file) => sum + loaded(file), 0);

  /** Nacheinander: Ein neuer Auftrag wartet, bis ein abgebrochener wirklich steht. */
  function serial<T>(work: () => Promise<T>): Promise<T> {
    const next = active.then(work, work);
    active = next.catch(() => undefined);
    return next;
  }

  async function unpack(plan: EnginePlan, signal: AbortSignal): Promise<string> {
    const archive = pathOf(plan.files.program);
    const target = join(dir, `programm-${plan.files.program.sha256.slice(0, 12)}`);
    const fresh = `${target}.neu`;
    await rm(fresh, { recursive: true, force: true });
    mkdirSync(fresh, { recursive: true });
    try {
      await run("tar", ["-xf", archive, "-C", fresh], { signal, timeout: 120_000 });
    } catch (cause) {
      signal.throwIfAborted();
      const full = /no space left/i.test(String((cause as { stderr?: unknown }).stderr));
      throw new EngineError(full ? "disk" : "start", `Entpacken gescheitert: ${cause instanceof Error ? cause.message.slice(0, 200) : ""}`);
    }
    await rm(target, { recursive: true, force: true });
    await rename(fresh, target);
    const program = findProgram(target);
    if (!program) throw new EngineError("start", "Programm fehlt im Paket");
    // Fehlt dem System etwas (zu alte Bibliotheken), zeigt es sich hier und nicht erst beim ersten Diktat.
    await run(program, ["--version"], { signal, timeout: 30_000 }).catch((cause: unknown) => {
      signal.throwIfAborted();
      throw new EngineError("start", `Programm startet nicht: ${String((cause as { stderr?: unknown }).stderr || cause).slice(0, 300)}`);
    });
    return program;
  }

  async function install(plan: EnginePlan, version: string, signal: AbortSignal, progress: (done: number) => void): Promise<InstalledEngine> {
    signal.throwIfAborted();
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    if ((await freeBytes(dir)) < neededBytes(plan, doneBytes(plan))) throw new EngineError("disk", "Zu wenig freier Speicherplatz");
    for (const file of allFiles(plan)) {
      if (sizeOf(pathOf(file)) === file.bytes) continue;
      const others = doneBytes(plan) - loaded(file);
      await download(deps, file, pathOf(file), signal, (bytes) => progress(others + bytes));
    }
    const engine: InstalledEngine = { version, label: plan.label, small: plan.small, program: await unpack(plan, signal), model: pathOf(plan.files.model), projector: pathOf(plan.files.projector) };
    signal.throwIfAborted();
    writeJson(record, engine);
    await tidy(engine);
    return engine;
  }

  /** Alles, was die neue Fassung nicht braucht: alte Modelle, das Archiv, Reste. */
  async function tidy(engine: InstalledEngine): Promise<void> {
    const keep = new Set([basename(wish), basename(record), basename(engine.model), basename(engine.projector), "server.pid"]);
    for (const name of readdirSync(dir)) {
      if (keep.has(name) || engine.program.startsWith(join(dir, name))) continue;
      await rm(join(dir, name), { recursive: true, force: true }).catch(() => undefined);
    }
  }

  return {
    installed() {
      const value = readJson(record) as Partial<InstalledEngine> | null;
      if (!value?.version || !value.label || !value.program || !value.model || !value.projector) return null;
      if (![value.program, value.model, value.projector].every(existsSync)) return null;
      return { version: value.version, label: value.label, small: value.small === true, program: value.program, model: value.model, projector: value.projector };
    },
    wanted: () => readJson(wish)?.["wanted"] === true,
    setWanted(wanted) {
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      writeJson(wish, { wanted });
    },
    doneBytes,
    install: (plan, version, signal, progress) => serial(() => install(plan, version, signal, progress)),
    remove: () => serial(() => rm(dir, { recursive: true, force: true })),
  };
}
