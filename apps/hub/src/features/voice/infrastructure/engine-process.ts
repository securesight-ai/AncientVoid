/**
 * Der laufende Dienst der eigenen Spracherkennung (ADR-0195): startet erst, wenn jemand spricht, hört nur auf diesem Rechner und nur
 * mit einem Schlüssel je Start, geht nach einer halben Stunde Ruhe wieder aus und kommt nach einem Absturz von selbst zurück.
 */
import { execFile, spawn, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { availableParallelism } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { EngineError, type EngineProcess, type InstalledEngine } from "../application/engine-ports.ts";

const run = promisify(execFile);

export interface EngineProcessDeps {
  dir: string;
  log(message: string, fields?: Record<string, unknown>): void;
  idleMs?: number;
  startMs?: number;
  answerMs?: number;
}

interface Running {
  child: ChildProcess;
  url: string;
  key: string;
  engine: InstalledEngine;
}

const IDLE_MS = 30 * 60_000;
/** Auf langsamen Platten dauert das Laden der 2 GB. */
const START_MS = 90_000;
/** 14 s Ton brauchen hier 1,5 s; auch ein schwacher Rechner ist nach einer Minute fertig oder hängt. */
const ANSWER_MS = 60_000;

const delay = (ms: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms); });

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      probe.close(() => (typeof address === "object" && address ? resolve(address.port) : reject(new Error("kein Port"))));
    });
  });
}

const exited = (child: ChildProcess): boolean => child.exitCode !== null || child.signalCode !== null || child.pid === undefined;

async function kill(child: ChildProcess): Promise<void> {
  if (exited(child)) return;
  const gone = new Promise<void>((resolve) => { child.once("exit", () => resolve()); });
  child.kill("SIGTERM");
  await Promise.race([gone, delay(2_000)]);
  if (!exited(child)) child.kill("SIGKILL");
}

export function createEngineProcess(deps: EngineProcessDeps): EngineProcess {
  const pidFile = join(deps.dir, "server.pid");
  let running: Running | null = null;
  let starting: Promise<Running> | null = null;
  let idle: NodeJS.Timeout | undefined;
  /** Zählt gewollte Stopps, damit eine laufende Frage danach nicht wieder startet. */
  let stops = 0;

  function touch(): void {
    clearTimeout(idle);
    idle = setTimeout(() => {
      deps.log("Spracherkennung: seit einer Weile unbenutzt, Speicher wird frei");
      void halt();
    }, deps.idleMs ?? IDLE_MS);
    idle.unref();
  }

  async function halt(): Promise<void> {
    clearTimeout(idle);
    const old = running;
    running = null;
    if (!old) return;
    await kill(old.child);
    rmSync(pidFile, { force: true });
  }

  /** Nach einem harten Ende des Hubs lebt der alte Dienst weiter und hält 2,5 GB fest. Nur unser eigener wird beendet. */
  async function sweep(): Promise<void> {
    let pid: number;
    try {
      pid = Number(readFileSync(pidFile, "utf8"));
    } catch {
      return;
    }
    rmSync(pidFile, { force: true });
    if (!Number.isInteger(pid) || pid < 2 || process.platform === "win32") return;
    const command = await run("ps", ["-ww", "-o", "args=", "-p", String(pid)]).then((out) => out.stdout, () => "");
    if (command.includes(deps.dir)) {
      try {
        process.kill(pid, "SIGKILL");
      } catch {
        // schon weg
      }
    }
  }

  async function launch(engine: InstalledEngine): Promise<Running> {
    await sweep();
    const [port, key] = [await freePort(), randomBytes(24).toString("hex")];
    const threads = Math.min(12, Math.max(2, Math.floor(availableParallelism() / 2)));
    const args = ["-m", engine.model, "--mmproj", engine.projector, "--host", "127.0.0.1", "--port", String(port), "-t", String(threads), "-c", "4096", "--parallel", "1", "--no-webui"];
    // Der Schlüssel steht in der Umgebung und nicht in der Prozessliste.
    const child = spawn(engine.program, args, { cwd: dirname(engine.program), stdio: ["ignore", "ignore", "pipe"], windowsHide: true, env: { PATH: process.env.PATH, HOME: process.env.HOME, SYSTEMROOT: process.env.SYSTEMROOT, TMPDIR: process.env.TMPDIR, LLAMA_API_KEY: key } });
    let tail = "";
    child.stderr.setEncoding("utf8").on("data", (text: string) => { tail = (tail + text).slice(-1500); });
    let failure: Error | null = null;
    child.on("error", (cause) => { failure = cause; });
    if (child.pid) {
      mkdirSync(deps.dir, { recursive: true });
      writeFileSync(pidFile, String(child.pid), { mode: 0o600 });
    }
    const url = `http://127.0.0.1:${port}`;
    const until = Date.now() + (deps.startMs ?? START_MS);
    while (!failure && !exited(child) && Date.now() < until) {
      const healthy = await fetch(`${url}/health`, { signal: AbortSignal.timeout(2_000) }).then((res) => res.ok, () => false);
      if (healthy) {
        const up: Running = { child, url, key, engine };
        child.once("exit", (code, signal) => {
          if (running !== up) return;
          running = null;
          deps.log("Spracherkennung: Dienst ist abgestürzt und startet beim nächsten Wort neu", { code, signal, tail: tail.slice(-400) });
        });
        return up;
      }
      await delay(100);
    }
    await kill(child);
    throw new EngineError("start", `Dienst startet nicht: ${String(failure ?? tail).slice(-400)}`);
  }

  async function ensure(engine: InstalledEngine): Promise<Running> {
    if (running && !exited(running.child) && running.engine.version === engine.version) return running;
    starting ??= halt()
      .then(() => launch(engine))
      .then((up) => (running = up))
      .finally(() => { starting = null; });
    return starting;
  }

  async function ask(up: Running, wav: Uint8Array<ArrayBuffer>, language: string): Promise<string> {
    const form = new FormData();
    form.set("file", new Blob([wav], { type: "audio/wav" }), "a.wav");
    form.set("language", language);
    form.set("response_format", "json");
    // Ohne diese Angabe würfelt der Dienst: dieselbe Aufnahme, jedes Mal ein anderer Text.
    form.set("temperature", "0");
    const response = await fetch(`${up.url}/v1/audio/transcriptions`, { method: "POST", body: form, headers: { authorization: `Bearer ${up.key}` }, signal: AbortSignal.timeout(deps.answerMs ?? ANSWER_MS) });
    if (!response.ok) throw new Error(`Dienst antwortet mit ${response.status}`);
    const body = (await response.json()) as { text?: unknown } | null;
    if (typeof body?.text !== "string") throw new Error("Dienst antwortet ohne Text");
    return body.text;
  }

  return {
    async recognise(engine, wav, language) {
      const before = stops;
      touch();
      try {
        const up = await ensure(engine);
        try {
          return await ask(up, wav, language);
        } catch (cause) {
          if (stops !== before) throw new EngineError("other", "Dienst wurde beendet");
          deps.log("Spracherkennung: Dienst antwortet nicht, Neustart", { cause: cause instanceof Error ? cause.message : String(cause) });
          if (running === up) await halt();
          return await ask(await ensure(engine), wav, language);
        }
      } finally {
        if (running) touch();
      }
    },
    warm(engine) {
      touch();
      ensure(engine).catch((cause: unknown) => deps.log("Spracherkennung: Vorladen gescheitert", { cause: cause instanceof Error ? cause.message : String(cause) }));
    },
    async stop() {
      stops += 1;
      await starting?.catch(() => undefined);
      await halt();
    },
  };
}
