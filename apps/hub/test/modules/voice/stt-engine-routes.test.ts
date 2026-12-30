import { once } from "node:events";
import { afterEach, describe, expect, it } from "vitest";
import WebSocket from "ws";
import { ProcessRunner } from "@ancientvoid/workers";
import type { SttEngineStatus } from "@ancientvoid/contracts";
import type { FastifyInstance } from "fastify";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { createHubApp } from "../../../src/composition/app.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { createApprovalService } from "../../../src/features/approvals/index.ts";
import { TokenService } from "../../../src/features/identity/infrastructure/tokens.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import type { SttEngine } from "../../../src/features/voice/index.ts";
import { wavOf } from "../../../src/features/voice/domain/wav.ts";
import { createSessionManager } from "../../support/session-manager.ts";
import { hubAppDeps } from "../../support/hub-app-deps.ts";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const TALK = Int16Array.from({ length: 16_000 }, (_, i) => (i % 2 ? 4000 : -4000));
const QUIET = new Int16Array(9_600);

function fakeEngine() {
  const calls: string[] = [];
  let state: SttEngineStatus["state"] = "missing";
  let broken = false;
  const recognise = async (samples: Int16Array, language: string): Promise<string> => {
    calls.push(`recognise ${language}`);
    if (broken) throw new Error("abgestürzt");
    return `Text aus ${Math.round(samples.length / 16_000)} s`;
  };
  const engine: SttEngine = {
    status: (other) => ({ state, engine: "Testohr", small: false, totalBytes: 100, doneBytes: state === "ready" ? 100 : 0, problem: null, other }),
    ready: () => (state === "ready" ? "Testohr" : null),
    install: () => { calls.push("install"); state = "installing"; },
    cancel: () => { calls.push("cancel"); state = "missing"; },
    remove: async () => { calls.push("remove"); state = "missing"; },
    warm: () => { calls.push("warm"); },
    recognise,
    transcribe: recognise,
    start: () => undefined,
    stop: async () => undefined,
  };
  return { engine, calls, ready: () => { state = "ready"; }, breakIt: () => { broken = true; } };
}

describe("Routen der eigenen Spracherkennung (ADR-0195)", () => {
  let app: FastifyInstance;
  let human: string;
  let agent: string;

  async function build(engine?: SttEngine) {
    const db = new HubDatabase(":memory:");
    const registry = new AdapterRegistry();
    const tokens = new TokenService(db);
    const session = createSessionManager({ db, events: new EventStore(mkdtempSync(join(tmpdir(), "ancientvoid-stt-"))), adapters: registry, workers: new ProcessRunner() });
    app = await createHubApp(hubAppDeps({ db, session, tokens, registry, approvals: createApprovalService(db), auth: { tokens, enforceTailnetIdentity: false }, projectRoots: [], ...(engine ? { sttEngine: engine } : {}) }));
    human = tokens.issue("pixel").token;
    agent = tokens.issue("agent:mcp").token;
  }
  afterEach(() => app.close());

  const call = (method: "GET" | "POST" | "DELETE", url: string, token = human, payload?: object | Buffer, headers = {}) =>
    app.inject({ method, url, headers: { authorization: `Bearer ${token}`, ...headers }, ...(payload ? { payload } : {}) });

  it("lässt nur Menschen einrichten, abbrechen und entfernen", async () => {
    const fake = fakeEngine();
    await build(fake.engine);
    expect((await call("GET", "/api/stt/engine")).json()).toMatchObject({ state: "missing", engine: "Testohr", other: null });
    for (const [method, url] of [["POST", "/api/stt/engine/install"], ["POST", "/api/stt/engine/cancel"], ["DELETE", "/api/stt/engine"]] as const) {
      expect((await call(method, url, agent)).statusCode).toBe(403);
    }
    expect(fake.calls).toEqual([]);
    const started = await call("POST", "/api/stt/engine/install");
    expect([started.statusCode, started.json().state]).toEqual([202, "installing"]);
    await call("POST", "/api/stt/engine/cancel");
    await call("DELETE", "/api/stt/engine");
    expect(fake.calls).toEqual(["install", "cancel", "remove"]);
  });

  it("übernimmt das Diktat ohne Neustart, sobald sie fertig ist", async () => {
    const fake = fakeEngine();
    await build(fake.engine);
    expect((await call("GET", "/api/stt")).json()).toMatchObject({ available: false });
    expect((await call("POST", "/api/stt/stream-ticket")).statusCode).toBe(501);
    fake.ready();
    expect((await call("GET", "/api/stt")).json()).toMatchObject({ available: true, streaming: true, engine: "Testohr" });
    const recording = Buffer.from(wavOf(TALK));
    const answer = await call("POST", "/api/stt", human, recording, { "content-type": "audio/wav", "x-av-language": "en" });
    expect(answer.json()).toMatchObject({ text: "Text aus 1 s", engine: "Testohr", audioMs: 1000 });
    await call("POST", "/api/stt", human, recording, { "content-type": "audio/wav" });
    expect(fake.calls).toEqual(["recognise en", "recognise de"]);
  });

  async function dictate(...frames: (Int16Array | object)[]) {
    const { ticket } = (await call("POST", "/api/stt/stream-ticket", human, { language: "en" })).json() as { ticket: string };
    const address = app.server.address() ?? (await app.listen({ host: "127.0.0.1", port: 0 }), app.server.address());
    const socket = new WebSocket(`ws://127.0.0.1:${(address as { port: number }).port}/api/stt/stream?ticket=${ticket}`);
    const events: { type: string }[] = [];
    socket.on("message", (raw: Buffer) => { events.push(JSON.parse(raw.toString()) as { type: string }); });
    const closed = once(socket, "close");
    await once(socket, "open");
    for (const frame of frames) socket.send(frame instanceof Int16Array ? Buffer.from(frame.buffer) : JSON.stringify(frame));
    const [code] = (await closed) as [number];
    return { events, code };
  }

  it("schreibt laufend mit und liefert zum Schluss den ganzen Text", async () => {
    const fake = fakeEngine();
    fake.ready();
    await build(fake.engine);
    const { events, code } = await dictate(TALK, QUIET, { type: "finish" });
    expect(events[0]).toEqual({ type: "ready" });
    expect(events).toContainEqual({ type: "partial", text: "Text aus 2 s", replace: true });
    expect(events.at(-1)).toEqual({ type: "final", text: "Text aus 2 s", engine: "Testohr" });
    expect(code).toBe(1000);
    expect(fake.calls.filter((entry) => entry !== "recognise en")).toEqual(["warm"]);
  });

  it("sagt dem Diktat Bescheid, wenn die Erkennung mittendrin ausfällt", async () => {
    const fake = fakeEngine();
    fake.ready();
    fake.breakIt();
    await build(fake.engine);
    const { events, code } = await dictate(TALK, QUIET);
    expect(events.at(-1)).toMatchObject({ type: "error" });
    expect(code).toBe(1011);
  });

  it("ohne Datenordner gibt es sie nicht", async () => {
    await build();
    expect((await call("GET", "/api/stt/engine")).statusCode).toBe(501);
    expect((await call("POST", "/api/stt/engine/install")).statusCode).toBe(501);
  });
});
