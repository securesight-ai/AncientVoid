import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSttEngine } from "../../../src/features/voice/application/engine.ts";
import { engineFor, ENGINE_CATALOG, type EngineCatalog, type EngineFile } from "../../../src/features/voice/domain/engine-catalog.ts";
import { createEngineFiles } from "../../../src/features/voice/infrastructure/engine-files.ts";
import { createEngineProcess } from "../../../src/features/voice/infrastructure/engine-process.ts";
import { createNodeTimers } from "../../../src/features/voice/infrastructure/node-io.ts";

/** Steht für das echte Programm: dieselben Schalter, derselbe Schlüssel, dieselbe Route. Das „Modell“ sagt, wie es sich benimmt. */
const PROGRAM = `#!${process.execPath}
const { createServer } = require("node:http");
const { readFileSync, appendFileSync } = require("node:fs");
if (process.argv.includes("--version")) process.exit(0);
const arg = (name) => process.argv[process.argv.indexOf(name) + 1];
const mode = () => { try { return readFileSync(arg("-m") + ".modus", "utf8"); } catch { return ""; } };
appendFileSync(arg("-m") + ".starts", process.pid + "\\n");
if (mode() === "startet nicht") { console.error("illegal instruction"); process.exit(1); }
createServer((req, res) => {
  if (req.url === "/health") return res.end("ok");
  if (req.headers.authorization !== "Bearer " + process.env.LLAMA_API_KEY || !process.env.LLAMA_API_KEY) { res.statusCode = 401; return res.end(); }
  if (mode() === "stürzt ab") process.exit(139);
  if (mode() === "stürzt einmal ab") { require("node:fs").writeFileSync(arg("-m") + ".modus", ""); process.exit(139); }
  let body = ""; req.setEncoding("latin1").on("data", (d) => { body += d; }).on("end", () => res.end(JSON.stringify({ text: " Hallo\\n " + (/name="language"\\r\\n\\r\\n(\\w+)/.exec(body) || [])[1] + " " + (/name="temperature"\\r\\n\\r\\n0/.test(body) ? "fest" : "gewürfelt") })));
}).listen(Number(arg("--port")), arg("--host"));
`;

const sha = (data: Buffer): string => createHash("sha256").update(data).digest("hex");
const TALK = Int16Array.from({ length: 16_000 }, (_, i) => (i % 2 ? 4000 : -4000));

describe("eigene Spracherkennung (ADR-0195)", () => {
  let dir: string;
  let server: Server;
  let contents: Map<string, Buffer>;
  let requests: { name: string; range: string | undefined }[];
  /** Verändert die nächste Antwort: bricht nach n Bytes ab, schweigt oder liefert einen Fehler. */
  let trouble: ((name: string) => { cut?: number; silent?: boolean; status?: number; noRange?: boolean } | undefined);
  let catalog: EngineCatalog;
  const engines: { stop(): Promise<void> }[] = [];

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), "ancientvoid-engine-"));
    const pack = join(dir, "paket", "llama-test");
    mkdirSync(pack, { recursive: true });
    writeFileSync(join(pack, "llama-server"), PROGRAM);
    chmodSync(join(pack, "llama-server"), 0o755);
    execFileSync("tar", ["-czf", join(dir, "programm.tar.gz"), "-C", join(dir, "paket"), "llama-test"]);
    contents = new Map([["programm.tar.gz", readFileSync(join(dir, "programm.tar.gz"))], ["modell.gguf", Buffer.alloc(200_000, 7)], ["ohr.gguf", Buffer.alloc(300_000, 9)]]);
    requests = [];
    trouble = () => undefined;
    server = createServer((req, res) => {
      const name = req.url!.slice(1);
      const data = contents.get(name)!;
      requests.push({ name, range: req.headers.range });
      const how = trouble(name) ?? {};
      if (how.silent) return;
      if (how.status) { res.statusCode = how.status; res.end("nein"); return; }
      const from = how.noRange ? 0 : Number(/bytes=(\d+)-/.exec(req.headers.range ?? "")?.[1] ?? 0);
      res.statusCode = from > 0 ? 206 : 200;
      const rest = data.subarray(from);
      if (how.cut === undefined) { res.end(rest); return; }
      res.setHeader("content-length", rest.length);
      res.write(rest.subarray(0, how.cut), () => { setTimeout(() => res.destroy(), 20); });
    });
    await new Promise<void>((resolve) => { server.listen(0, "127.0.0.1", resolve); });
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const file = (name: string): EngineFile => ({ name, url: `${base}/${name}`, bytes: contents.get(name)!.length, sha256: sha(contents.get(name)!) });
    const model = { label: "Testohr", model: file("modell.gguf"), projector: file("ohr.gguf") };
    catalog = { version: "1", programs: { [`${process.platform}-${process.arch}`]: file("programm.tar.gz") }, large: model, small: { ...model, label: "Testohr klein" } };
  });

  afterEach(async () => {
    for (const engine of engines.splice(0)) await engine.stop();
    server.closeAllConnections();
    await new Promise((resolve) => { server.close(resolve); });
    rmSync(dir, { recursive: true, force: true });
  });

  function build(options: { memoryBytes?: number; free?: number; stallMs?: number; idleMs?: number; platform?: string; now?: () => number } = {}) {
    const home = join(dir, "voice-engine");
    const logs: string[] = [];
    const log = (message: string): void => { logs.push(message); };
    const service = createEngineProcess({ dir: home, log, startMs: 10_000, answerMs: 5_000, ...(options.idleMs ? { idleMs: options.idleMs } : {}) });
    const engine = createSttEngine({
      catalog,
      machine: { platform: options.platform ?? process.platform, arch: process.arch, memoryBytes: options.memoryBytes ?? 32 * 1024 ** 3 },
      files: createEngineFiles({ dir: home, fetch: (url, init) => fetch(url, init), wait: async (_ms, signal) => signal.throwIfAborted(), stallMs: options.stallMs ?? 5_000, ...(options.free !== undefined ? { freeBytes: async () => options.free! } : {}) }),
      process: service,
      timers: createNodeTimers(),
      nowMs: options.now ?? Date.now,
      log,
    });
    engines.push(engine);
    const reach = (state: string) => vi.waitFor(() => { expect(engine.status(null).state).toBe(state); }, { timeout: 15_000, interval: 20 });
    const starts = (): number[] => { try { return readFileSync(join(home, "modell.gguf.starts"), "utf8").trim().split("\n").map(Number); } catch { return []; } };
    return { engine, service, home, logs, reach, starts, behave: (mode: string) => writeFileSync(join(home, "modell.gguf.modus"), mode) };
  }
  const alive = (pid: number): boolean => { try { process.kill(pid, 0); return true; } catch { return false; } };

  it("lädt, prüft, entpackt, startet beim ersten Diktat und räumt das Archiv weg", async () => {
    const { engine, home, reach, starts } = build();
    expect(engine.status("whisper")).toMatchObject({ state: "missing", engine: "Testohr", small: false, doneBytes: 0, other: "whisper" });
    engine.install();
    expect(engine.status(null).state).toBe("installing");
    await reach("ready");
    expect(engine.ready()).toBe("Testohr");
    expect(readdirSync(home).sort()).toEqual(["engine.json", "install.json", "modell.gguf", "ohr.gguf", expect.stringMatching(/^programm-/)]);
    expect(starts()).toHaveLength(0);
    expect(await engine.recognise(TALK, "de")).toBe("Hallo de fest");
    expect(await engine.transcribe(TALK, "en")).toBe("Hallo en fest");
    expect(starts()).toHaveLength(1);
    await engine.stop();
    expect(alive(starts()[0]!)).toBe(false);
  });

  it("macht nach Verbindungsabbrüchen und nach einem Neustart des Hubs dort weiter, wo der Download stand", async () => {
    let cuts = 0;
    trouble = (name) => (name === "ohr.gguf" && cuts++ < 4 ? { cut: 50_000 } : undefined);
    const first = build();
    first.engine.install();
    await vi.waitFor(() => { expect(statSync(join(first.home, "ohr.gguf.part")).size).toBeGreaterThan(40_000); }, { timeout: 5_000, interval: 5 });
    await first.engine.stop();
    const again = build();
    expect(again.engine.status(null).doneBytes).toBeGreaterThan(200_000);
    again.engine.start();
    await again.reach("ready");
    const modelRequests = requests.filter((request) => request.name === "modell.gguf");
    expect(modelRequests).toHaveLength(1);
    expect(requests.filter((request) => request.name === "ohr.gguf").slice(1).every((request) => request.range !== undefined)).toBe(true);
  });

  it("fängt von vorn an, wenn der Server keine Teile kann, und merkt einen stummen Server", async () => {
    let calls = 0;
    trouble = (name) => (name !== "modell.gguf" ? undefined : [{ cut: 30_000 }, { silent: true }, { noRange: true }][calls++]);
    const { engine, reach } = build({ stallMs: 300 });
    engine.install();
    await reach("ready");
    expect(calls).toBe(3);
  });

  it("bestellt sie wieder, wenn jemand nach dem Absagen doch Ja sagt", async () => {
    const { engine, home, reach } = build();
    const wanted = (): unknown => JSON.parse(readFileSync(join(home, "install.json"), "utf8")).wanted;
    engine.install();
    await reach("ready");
    engine.cancel();
    expect(wanted()).toBe(false);
    // Danach wieder „Jetzt einrichten“: die Dateien sind schon da, der Wunsch muss trotzdem gelten.
    engine.install();
    await reach("ready");
    expect(wanted()).toBe(true);
  });

  it("nimmt keine beschädigte Datei an", async () => {
    contents.set("ohr.gguf", Buffer.alloc(300_000, 8));
    const { engine, home, reach } = build();
    engine.install();
    await reach("failed");
    expect(engine.status(null).problem).toBe("checksum");
    expect(existsSync(join(home, "ohr.gguf"))).toBe(false);
    expect(engine.ready()).toBeNull();
  });

  it.each([["network", { status: 503 }, {}], ["disk", undefined, { free: 1_000 }]] as const)("nennt den Grund: %s", async (problem, answer, options) => {
    trouble = () => answer;
    const { engine, reach } = build(options);
    engine.install();
    await reach("failed");
    expect(engine.status(null).problem).toBe(problem);
    trouble = () => undefined;
    if (problem === "network") {
      engine.install();
      await reach("ready");
    }
  });

  it("bricht auf Wunsch ab, merkt sich das über den Neustart und entfernt alles", async () => {
    trouble = (name) => (name === "modell.gguf" ? { silent: true } : undefined);
    const { engine, home, reach } = build();
    engine.install();
    await vi.waitFor(() => { expect(requests.some((request) => request.name === "modell.gguf")).toBe(true); });
    engine.cancel();
    expect(engine.status(null)).toMatchObject({ state: "missing", problem: null });
    const later = build();
    later.engine.start();
    expect(later.engine.status(null).state).toBe("missing");
    trouble = () => undefined;
    later.engine.install();
    await later.reach("ready");
    await reach("ready");
    await later.engine.remove();
    expect(existsSync(home)).toBe(false);
    expect(later.engine.status(null).state).toBe("missing");
  });

  it("kommt nach einem Absturz von selbst zurück und räumt einen vergessenen Dienst weg", async () => {
    const { engine, home, reach, starts, behave } = build();
    engine.install();
    await reach("ready");
    await engine.recognise(TALK, "de");
    behave("stürzt einmal ab");
    expect(await engine.recognise(TALK, "de")).toBe("Hallo de fest");
    expect(starts()).toHaveLength(2);
    // Der Hub ist hart gestorben: Der Dienst lebt, der neue Hub weiß nur aus der Datei davon.
    const orphan = starts()[1]!;
    const next = build();
    expect(await next.engine.recognise(TALK, "de")).toBe("Hallo de fest");
    await vi.waitFor(() => { expect(alive(orphan)).toBe(false); });
    expect(existsSync(join(home, "server.pid"))).toBe(true);
  });

  it("meldet die neue Fassung erst bereit, wenn der alte Prozess gestoppt ist", async () => {
    const { engine, service, reach } = build();
    let release!: () => void;
    const stopped = new Promise<void>((resolve) => { release = resolve; });
    const stop = vi.spyOn(service, "stop").mockReturnValueOnce(stopped);
    engine.install();
    try {
      await vi.waitFor(() => expect(stop).toHaveBeenCalled(), { timeout: 10_000 });
      expect(engine.ready()).toBeNull();
      expect(engine.status(null).state).toBe("installing");
    } finally {
      release();
    }
    await reach("ready");
    expect(engine.ready()).toBe("Testohr");
  });

  it("gibt nach mehreren Fehlschlägen eine Weile auf, damit das Diktat den Ausweichweg nimmt", async () => {
    let now = 1_000;
    const { engine, reach, behave } = build({ now: () => now });
    engine.install();
    await reach("ready");
    behave("startet nicht");
    for (let i = 0; i < 3; i++) await expect(engine.recognise(TALK, "de")).rejects.toThrow("startet nicht");
    expect(engine.ready()).toBeNull();
    expect(engine.status(null)).toMatchObject({ state: "failed", problem: "start" });
    behave("");
    now += 6 * 60_000;
    expect(engine.ready()).toBe("Testohr");
    expect(await engine.recognise(TALK, "de")).toBe("Hallo de fest");
  });

  it("gibt den Speicher nach einer Weile Ruhe frei und startet beim nächsten Wort neu", async () => {
    const { engine, reach, starts } = build({ idleMs: 150 });
    engine.install();
    await reach("ready");
    await engine.recognise(TALK, "de");
    await vi.waitFor(() => { expect(alive(starts()[0]!)).toBe(false); }, { timeout: 5_000 });
    expect(await engine.recognise(TALK, "de")).toBe("Hallo de fest");
    expect(starts()).toHaveLength(2);
  });

  it("wechselt auf eine neue Fassung und hört bis dahin mit der alten zu", async () => {
    const old = build();
    old.engine.install();
    await old.reach("ready");
    await old.engine.stop();
    contents.set("neu.gguf", Buffer.alloc(100_000, 5));
    catalog = { ...catalog, version: "2", large: { ...catalog.large, label: "Testohr 2", model: { name: "neu.gguf", url: catalog.large.model.url.replace("modell", "neu"), bytes: 100_000, sha256: sha(contents.get("neu.gguf")!) } } };
    const next = build();
    next.engine.start();
    expect(next.engine.ready()).toBe("Testohr");
    await vi.waitFor(() => { expect(next.engine.ready()).toBe("Testohr 2"); }, { timeout: 10_000 });
    await vi.waitFor(() => { expect(existsSync(join(next.home, "modell.gguf"))).toBe(false); });
  });

  it("wählt die Fassung nach dem Rechner", () => {
    const GIB = 1024 ** 3;
    expect(engineFor(ENGINE_CATALOG, { platform: "linux", arch: "x64", memoryBytes: 15.5 * GIB })).toMatchObject({ ok: true, plan: { small: false } });
    expect(engineFor(ENGINE_CATALOG, { platform: "darwin", arch: "arm64", memoryBytes: 8 * GIB })).toMatchObject({ ok: true, plan: { small: true } });
    expect(engineFor(ENGINE_CATALOG, { platform: "linux", arch: "x64", memoryBytes: 2 * GIB })).toEqual({ ok: false, problem: "memory" });
    expect(engineFor(ENGINE_CATALOG, { platform: "darwin", arch: "x64", memoryBytes: 32 * GIB })).toEqual({ ok: false, problem: "platform" });
    const { engine } = build({ platform: "sunos" });
    engine.install();
    expect(engine.status(null)).toMatchObject({ state: "unsupported", problem: "platform" });
  });
});
