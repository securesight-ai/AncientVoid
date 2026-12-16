/**
 * EPIC-P101 T101.34 / D8 — Composition startet und stoppt in Reihenfolge.
 * Kein echter Hub: Fakes für startAll/stopAll, `httpThenDb` an nackten Fastify-Apps + lautes disabled-Null.
 */
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { connect } from "node:net";
import fastifyWebsocket from "@fastify/websocket";
import Fastify from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sessionsStop } from "../src/composition/boot-lifecycle.ts";
import { unavailable } from "../src/composition/disabled/unavailable.ts";
import { closeBounded, httpThenDb, startAll, stopAll, type Startable, type Stoppable } from "../src/composition/lifecycle.ts";

function fake(name: string, log: string[]): Startable & Stoppable {
  return {
    name,
    start: () => {
      log.push(`start:${name}`);
    },
    stop: () => {
      log.push(`stop:${name}`);
    },
  };
}

describe("composition lifecycle (D8)", () => {
  it("startAll vorwärts, stopAll rückwärts", async () => {
    const log: string[] = [];
    const items = [fake("legacy", log), fake("vault", log), fake("announce", log)];
    await startAll(items);
    await stopAll(items);
    expect(log).toEqual([
      "start:legacy",
      "start:vault",
      "start:announce",
      "stop:announce",
      "stop:vault",
      "stop:legacy",
    ]);
  });

  it("asymmetrische Shutdown-Liste: stopAll kehrt die übergebene Reihenfolge um", async () => {
    const log: string[] = [];
    // Wie legacy.ts: Array endet mit dem, was zuerst stoppen soll.
    const shutdown: Stoppable[] = [
      fake("pidLock", log),
      fake("db", log),
      fake("transcriptRefresh", log),
    ];
    await stopAll(shutdown);
    expect(log).toEqual(["stop:transcriptRefresh", "stop:db", "stop:pidLock"]);
  });
});

/** Nur die Frist läuft über die gefälschte Uhr — I/O und Hooks bleiben echt. */
function fristGefälscht(): { toFake: ("setTimeout" | "clearTimeout")[] } {
  return { toFake: ["setTimeout", "clearTimeout"] };
}

const FRIST_WARNUNG = "http: nicht innerhalb der Frist geschlossen — der Stopp geht weiter";

describe("httpThenDb — die App schließt vor der DB, ohne den Stopp aufzuhalten (BUG-0374)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("stopAll schließt erst die App, dann die Datenbank, und lässt keine Frist zurück", async () => {
    vi.useFakeTimers(fristGefälscht());
    const app = Fastify();
    const folge: string[] = [];
    app.addHook("onClose", async () => {
      folge.push("app");
    });
    const warn = vi.fn();
    await stopAll(httpThenDb(app, () => { folge.push("db"); }, warn));
    expect(folge).toEqual(["app", "db"]);
    expect(warn).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("schließt die Datenbank auch dann, wenn die App nicht rechtzeitig schließt — und meldet es", async () => {
    vi.useFakeTimers(fristGefälscht());
    const app = Fastify();
    app.addHook("preClose", () => new Promise<void>(() => undefined));
    const dbZu = vi.fn();
    const warn = vi.fn();
    const stopped = stopAll(httpThenDb(app, dbZu, warn));
    await vi.advanceTimersByTimeAsync(1_999);
    expect(dbZu).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await stopped;
    expect(dbZu).toHaveBeenCalledOnce();
    expect(warn).toHaveBeenCalledExactlyOnceWith(FRIST_WARNUNG, { fristMs: 2_000 });
  });

  it("ein Fehler beim Schließen hält den Stopp nicht auf — und wird gemeldet", async () => {
    const app = Fastify();
    app.addHook("preClose", async () => {
      throw new Error("hook kaputt");
    });
    const dbZu = vi.fn();
    const warn = vi.fn();
    await stopAll(httpThenDb(app, dbZu, warn));
    expect(dbZu).toHaveBeenCalledOnce();
    expect(warn).toHaveBeenCalledExactlyOnceWith("http: Fehler beim Schließen — der Stopp geht weiter", {
      err: "hook kaputt",
    });
  });

  it("ein stummer WebSocket-Peer beantwortet den Close-Frame nicht und hält den Stopp trotzdem nicht auf", async () => {
    const app = Fastify();
    await app.register(fastifyWebsocket);
    app.get("/ws", { websocket: true }, () => undefined);
    await app.listen({ port: 0, host: "127.0.0.1" });
    const peer = connect((app.server.address() as { port: number }).port, "127.0.0.1");
    try {
      // Handshake von Hand sprechen und danach schweigen: kein Close-Frame, die Verbindung bleibt.
      peer.write(
        `GET /ws HTTP/1.1\r\nHost: localhost\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n` +
          `Sec-WebSocket-Key: ${randomBytes(16).toString("base64")}\r\nSec-WebSocket-Version: 13\r\n\r\n`,
      );
      const [antwort] = await once(peer, "data");
      expect(String(antwort)).toContain("101 Switching Protocols");

      vi.useFakeTimers(fristGefälscht());
      const dbZu = vi.fn();
      const warn = vi.fn();
      const stopped = stopAll(httpThenDb(app, dbZu, warn));
      await vi.advanceTimersByTimeAsync(2_000);
      await stopped;
      expect(warn).toHaveBeenCalledExactlyOnceWith(FRIST_WARNUNG, { fristMs: 2_000 });
      expect(dbZu).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
      peer.destroy();
      await app.close();
    }
  });
});

describe("closeBounded — Stopp-Schritt mit Frist, auch ohne App (BUG-0376)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("ohne Dienst gibt es nichts zu schließen — kein Warten, keine Meldung", async () => {
    vi.useFakeTimers(fristGefälscht());
    const warn = vi.fn();
    await closeBounded("teamListener", () => undefined, warn).stop();
    expect(warn).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("ein synchroner Fehler beim Schließen wird gemeldet und hält den Stopp nicht auf", async () => {
    const warn = vi.fn();
    await closeBounded("teamListener", () => {
      throw new Error("sofort kaputt");
    }, warn).stop();
    expect(warn).toHaveBeenCalledExactlyOnceWith("teamListener: Fehler beim Schließen — der Stopp geht weiter", { err: "sofort kaputt" });
  });

  it("meldet die Frist unter dem Namen des Schritts", async () => {
    vi.useFakeTimers(fristGefälscht());
    const warn = vi.fn();
    const stopped = closeBounded("teamListener", () => new Promise<void>(() => undefined), warn).stop();
    await vi.advanceTimersByTimeAsync(1_999);
    expect(warn).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await stopped;
    expect(warn).toHaveBeenCalledExactlyOnceWith("teamListener: nicht innerhalb der Frist geschlossen — der Stopp geht weiter", { fristMs: 2_000 });
  });
});

describe("sessionsStop — Stopp der Sessions mit eigener Frist (BUG-0398)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  /** Schluss der Stopp-Liste wie in bootLifecycle: Sessions, dann http → db, dann das PID-Lock. */
  function schluss(
    shutdown: () => Promise<void>,
    folge: string[],
    logger: { info: (...args: unknown[]) => void; warn: (...args: unknown[]) => void },
  ): Stoppable[] {
    const app = Fastify();
    app.addHook("onClose", async () => {
      folge.push("http");
    });
    return [
      { name: "pidLock", stop: () => { folge.push("pidLock"); } },
      ...httpThenDb(app, () => { folge.push("db"); }, logger.warn),
      sessionsStop({ kind: "process" }, { shutdown }, logger),
    ];
  }

  it("ein nie endender Sessions-Stopp hält stopAll nicht auf — Warnung mit der Frist, danach http, DB und PID-Lock", async () => {
    vi.useFakeTimers(fristGefälscht());
    const folge: string[] = [];
    const warn = vi.fn();
    const stopped = stopAll(schluss(() => new Promise<void>(() => undefined), folge, { info: () => undefined, warn }));
    await vi.advanceTimersByTimeAsync(9_999);
    expect(warn).not.toHaveBeenCalled();
    expect(folge).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    await stopped;
    expect(warn).toHaveBeenCalledExactlyOnceWith("sessions: nicht innerhalb der Frist geschlossen — der Stopp geht weiter", { fristMs: 10_000 });
    expect(folge).toEqual(["http", "db", "pidLock"]);
  });

  it("ein Sessions-Stopp, der endet: keine Meldung, keine Frist, der Rest läuft in Ordnung", async () => {
    vi.useFakeTimers(fristGefälscht());
    const folge: string[] = [];
    const warn = vi.fn();
    const info = vi.fn();
    const shutdown = vi.fn(async () => {
      folge.push("sessions");
    });
    await stopAll(schluss(shutdown, folge, { info, warn }));
    expect(shutdown).toHaveBeenCalledExactlyOnceWith({ keepWorkers: false });
    expect(info).toHaveBeenCalledExactlyOnceWith("stopping hub", { keepWorkers: false });
    expect(folge).toEqual(["sessions", "http", "db", "pidLock"]);
    expect(warn).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("tmux-Runner: die Worker überleben den Stopp (keepWorkers)", async () => {
    const shutdown = vi.fn(async () => undefined);
    const info = vi.fn();
    await sessionsStop({ kind: "tmux" }, { shutdown }, { info, warn: vi.fn() }).stop();
    expect(shutdown).toHaveBeenCalledExactlyOnceWith({ keepWorkers: true });
    expect(info).toHaveBeenCalledExactlyOnceWith("stopping hub", { keepWorkers: true });
  });

  it("ein Fehler im Sessions-Stopp wird gemeldet und hält den Stopp nicht auf", async () => {
    const warn = vi.fn();
    const logger = { info: () => undefined, warn };
    await sessionsStop({ kind: "process" }, { shutdown: async () => { throw new Error("store kaputt"); } }, logger).stop();
    expect(warn).toHaveBeenCalledExactlyOnceWith("sessions: Fehler beim Schließen — der Stopp geht weiter", { err: "store kaputt" });
  });
});

describe("composition/disabled (D9)", () => {
  it("unavailable meldet laut nicht eingerichtet", () => {
    expect(() => unavailable("gatekeeper")).toThrow(/nicht eingerichtet/);
  });
});
