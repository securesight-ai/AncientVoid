/**
 * EPIC-P125 (ADR-0167): hier und nur hier spricht apps mit node:* — Umgebung, Starter-Verzeichnisse,
 * Pfadsuche und Prozess-Start. Jeder Aufruf liest die Umgebung neu: Der Starter ändert sich ohne den Hub.
 */
import { spawn } from "node:child_process";
import { accessSync, constants, existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { delimiter, join } from "node:path";
import { applicationDirs, launcherId, type LauncherEnv, type LauncherFile } from "../domain/launcher-entry.ts";
import type { LauncherIo, StartOutcome } from "../application/ports.ts";
import { readIcon, readIconFiles } from "./node-icons.ts";

/** Wie lange ein gestarteter Prozess Zeit hat, mit einem Fehler zu enden; danach gilt er als laufend. */
const START_GRACE_MS = 1500;
const DETAIL_MAX_CHARS = 2000;
const DEFAULT_DATA_DIRS = ["/usr/local/share", "/usr/share"];

/** Sprache aus `LC_ALL`, `LC_MESSAGES`, `LANG` — die erste gesetzte Angabe gewinnt, etwa `de_DE.UTF-8` → `de`. */
function languageOf(env: NodeJS.ProcessEnv): string | null {
  const match = /^([A-Za-z]{2,3})/.exec(env.LC_ALL || env.LC_MESSAGES || env.LANG || "");
  return match ? match[1]!.toLowerCase() : null;
}

/** Die Ausblendungen des Starters von Omarchy: eine Kennung je Zeile; ohne Datei keine. */
function launcherHides(omarchyPath: string | undefined): string[] {
  const file = join(omarchyPath ?? "/usr/share/omarchy", "default", "omarchy", "launcher.hides");
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8")
    .split("\n")
    .map((line) => line.replace(/\.desktop$/, "").trim())
    .filter((line) => line !== "");
}

function envOf(env: NodeJS.ProcessEnv): LauncherEnv {
  const home = env.HOME ?? "";
  const dataDirs = (env.XDG_DATA_DIRS ?? "").split(":").filter((part) => part !== "");
  return {
    home,
    dataHome: env.XDG_DATA_HOME || join(home, ".local", "share"),
    dataDirs: dataDirs.length > 0 ? dataDirs : DEFAULT_DATA_DIRS,
    desktops: [env.XDG_CURRENT_DESKTOP, env.XDG_SESSION_DESKTOP, env.DESKTOP_SESSION].flatMap((value) => (value ?? "").split(":")),
    language: languageOf(env),
    hides: launcherHides(env.OMARCHY_PATH),
  };
}

function isFile(path: string): boolean {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

function canRun(path: string): boolean {
  try {
    accessSync(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/** `.desktop`-Dateien unter `dir` mit relativem Pfad, auch hinter Verknüpfungen; ein fehlendes Verzeichnis ist leer. */
function desktopFiles(dir: string): string[] {
  let names: string[];
  try {
    names = readdirSync(dir, { recursive: true, encoding: "utf8" });
  } catch {
    return [];
  }
  return names.filter((name) => name.endsWith(".desktop") && isFile(join(dir, name))).sort();
}

function readEntry(dir: string, relative: string): LauncherFile | null {
  try {
    return { id: launcherId(relative), content: readFileSync(join(dir, relative), "utf8") };
  } catch {
    return null;
  }
}

export function createNodeLauncherIo(): LauncherIo {
  return {
    env: () => envOf(process.env),

    readEntries() {
      return applicationDirs(envOf(process.env), existsSync)
        .flatMap((dir) => desktopFiles(dir).map((relative) => readEntry(dir, relative)))
        .filter((file): file is LauncherFile => file !== null);
    },

    readIconFiles: () => readIconFiles(envOf(process.env)),
    readIcon,
    now: () => Date.now(),

    hasCommand(name) {
      return (process.env.PATH ?? "")
        .split(delimiter)
        .some((dir) => dir !== "" && existsSync(join(dir, name)) && canRun(join(dir, name)));
    },

    // Executor-Form: lib ist ES2023, Promise.withResolvers noch nicht typisiert.
    start: (argv) =>
      new Promise<StartOutcome>((resolve) => {
        const child = spawn(argv[0]!, argv.slice(1), { detached: true, stdio: ["ignore", "ignore", "pipe"] });
        let detail = "";
        const finish = (outcome: StartOutcome) => {
          clearTimeout(timer);
          child.stderr?.destroy();
          child.unref();
          resolve(outcome);
        };
        const timer = setTimeout(() => finish({ ok: true }), START_GRACE_MS);
        child.stderr?.on("data", (chunk: Buffer) => {
          detail = (detail + chunk.toString("utf8")).slice(-DETAIL_MAX_CHARS);
        });
        child.on("error", (error) => finish({ ok: false, detail: error.message }));
        // `close` statt `exit`: Erst danach steht die ganze Ausgabe im Fehlerkanal, sonst fehlt der Grund.
        child.on("close", (code) => {
          if (code === 0) finish({ ok: true });
          else finish({ ok: false, detail: detail.trim() || `Prozess endete mit Code ${code ?? "Signal"}` });
        });
      }),
  };
}
