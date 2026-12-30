import { KIOSK_COMPANION_CAPABILITY } from "@ancientvoid/contracts";
import { createApprovalService } from "../../../src/features/approvals/index.ts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import type { SessionsService as SessionManager } from "../../../src/features/sessions/application/sessions-service.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import WebSocket, { WebSocketServer } from "ws";
import { ProcessRunner } from "@ancientvoid/workers";
import type { FastifyInstance } from "fastify";
import { createHubApp } from "../../../src/composition/app.ts";
import { projectVocabulary } from "../../../src/features/voice/index.ts";
import { createSessionManager } from "../../../../../apps/hub/test/support/session-manager.ts";
import { TokenService } from "../../../src/features/identity/infrastructure/tokens.ts";
import { hubAppDeps } from "../../support/hub-app-deps.ts";


/** A 16 kHz mono 16-bit WAV of `ms` silence — what whisper-server wants. */
function wav(ms: number): Buffer {
  const data = Buffer.alloc(Math.round((ms / 1000) * 32_000));
  const h = Buffer.alloc(44);
  h.write("RIFF", 0);
  h.writeUInt32LE(36 + data.length, 4);
  h.write("WAVEfmt ", 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(16_000, 24);
  h.writeUInt32LE(32_000, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write("data", 36);
  h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

/** T10.2 (ADR-0028): recording in, editable text out — nothing sent or run. */
describe("local speech-to-text route (T10.2)", () => {
  let dir: string;
  let app: FastifyInstance;
  let sessions: SessionManager;
  let human: string;
  let agent: string;
  let kiosk: string;
  let streamServer: WebSocketServer | undefined;
  let forwardedAudio = 0;
  let streamDelta = "Stopp";
  /** Erste Antwort der Erkennung auf `session.update` — roher Textframe, für BUG-0439. */
  let upstreamFrame: string | undefined;
  let upstream: { status: number; body: unknown };
  const seen: string[] = [];

  async function build(withStt: boolean, withStreaming = false) {
    dir = await mkdtemp(join(tmpdir(), "ancientvoid-stt-"));
    const db = new HubDatabase(":memory:");
    const registry = new AdapterRegistry();
    const tokens = new TokenService(db);
    sessions = createSessionManager({
                                    db: db,
                                    events: new EventStore(join(dir, ".data")),
                                    adapters: registry,
                                    workers: new ProcessRunner(),
                                  });
    const fetchFake = (async (url: string, init?: RequestInit) => {
      // BUG-0214: der Hub fragt den Lebenszeichen-Pfad des Erkenners ab, bevor er
      // "verfuegbar" behauptet. Ein echter Dienst antwortet dort ohne Ton.
      if (String(url).endsWith("/health")) return new Response("ok", { status: 200 });
      seen.push(Buffer.from(init?.body as Buffer).toString("latin1"));
      return new Response(JSON.stringify(upstream.body), { status: upstream.status });
    }) as unknown as typeof fetch;
    let streaming: { url: string; endpointingMs: number } | undefined;
    if (withStreaming) {
      streamServer = new WebSocketServer({ host: "127.0.0.1", port: 0 });
      await once(streamServer, "listening");
      const address = streamServer.address();
      if (!address || typeof address === "string") throw new Error("stream test server did not bind");
      streaming = { url: `ws://127.0.0.1:${address.port}/v1/audio/transcriptions/realtime`, endpointingMs: 800 };
      streamServer.on("connection", (socket) => socket.on("message", (raw, isBinary) => {
        if (isBinary) {
          forwardedAudio += Buffer.isBuffer(raw) ? raw.length : Array.isArray(raw) ? Buffer.concat(raw).length : raw.byteLength;
          socket.send(JSON.stringify({ type: "conversation.item.input_audio_transcription.delta", delta: streamDelta }));
          return;
        }
        const message = JSON.parse(raw.toString()) as { type?: string };
        if (message.type === "session.update") socket.send(upstreamFrame ?? JSON.stringify({ type: "session.updated" }));
        if (message.type === "input_audio_buffer.commit") socket.send(JSON.stringify({ type: "conversation.item.input_audio_transcription.completed", transcript: "Stopp" }));
      }));
    }
    const stt = withStt ? { url: "http://stt/inference", engine: "whisper-test", language: "de", vocabulary: "Worktree, Vitest", timeoutMs: 5_000, fetch: fetchFake, ...(streaming ? { streaming } : {}) } : undefined;
    app = await createHubApp(hubAppDeps({ db,  session: sessions, tokens, registry, approvals: createApprovalService(db), auth: { tokens, enforceTailnetIdentity: false }, projectRoots: [], ...(stt ? { stt } : {}) }));
    human = tokens.issue("pixel").token;
    agent = tokens.issue("agent:mcp").token;
    kiosk = tokens.issue("companion:fixture", [KIOSK_COMPANION_CAPABILITY]).token;
  }
  const post = (token: string, body: Buffer, type = "audio/wav") => app.inject({ method: "POST", url: "/api/stt", headers: { authorization: `Bearer ${token}`, "content-type": type }, payload: body });

  it("allows scoped local English STT without exposing any streaming ticket", async () => {
    await build(true);
    const headers = { authorization: `Bearer ${kiosk}`, "content-type": "audio/wav", "x-av-kiosk-language": "en" };
    const response = await app.inject({ method: "POST", url: "/api/stt", headers, payload: wav(250) });
    expect(response.statusCode).toBe(200);
    expect(seen[0]).toContain('name="language"\r\n\r\nen\r\n');
    const bad = await app.inject({ method: "POST", url: "/api/stt", headers: { ...headers, "x-av-kiosk-language": "fr" }, payload: wav(250) });
    expect(bad.statusCode).toBe(400);
    expect((await app.inject({ method: "POST", url: "/api/stt/stream-ticket", headers: { authorization: headers.authorization }, payload: {} })).statusCode).toBe(403);
  });

  beforeEach(() => {
    upstream = { status: 200, body: { text: "  Starte die Tests\n im Worktree " } };
    seen.length = 0;
    forwardedAudio = 0;
    streamDelta = "Stopp";
    upstreamFrame = undefined;
  });
  afterEach(async () => {
    await sessions.shutdown();
    await app.close();
    if (streamServer) await new Promise<void>((resolve) => streamServer!.close(() => resolve()));
    streamServer = undefined;
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  it("a WAV goes to the recogniser with language and vocabulary; the text comes back tidy with timings", async () => {
    await build(true);
    const status = await app.inject({ method: "GET", url: "/api/stt", headers: { authorization: `Bearer ${human}` } });
    expect(status.json()).toMatchObject({ available: true, engine: "whisper-test", local: true });
    const res = await post(human, wav(1000));
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ text: "Starte die Tests im Worktree", engine: "whisper-test", audioMs: 1000 });
    expect(seen[0]).toMatch(/name="language"\r\n\r\nde/);
    expect(seen[0]).toMatch(/name="prompt"\r\n\r\nWorktree, Vitest/);
    expect(seen[0]).toContain("RIFF");
    // Transcribing starts nothing: no session, no event.
    expect(sessions.list()).toHaveLength(0);
  });

  it("an agent token may not transcribe (voice.transcribe is a person's channel)", async () => {
    await build(true);
    expect((await post(agent, wav(500))).statusCode).toBe(403);
    expect(seen).toHaveLength(0);
  });

  it("proxies PCM deltas with a single-use ticket and never writes partial text to a session", async () => {
    await build(true, true);
    const response = await app.inject({ method: "POST", url: "/api/stt/stream-ticket", headers: { authorization: `Bearer ${human}` } });
    expect(response.statusCode).toBe(201);
    const { ticket } = response.json() as { ticket: string };
    expect(ticket).toHaveLength(43);
    await app.listen({ host: "127.0.0.1", port: 0 });
    const address = app.server.address();
    if (!address || typeof address === "string") throw new Error("Hub test server did not bind");
    const socket = new WebSocket(`ws://127.0.0.1:${address.port}/api/stt/stream?ticket=${ticket}`);
    await once(socket, "open");
    const readyRaw = (await once(socket, "message"))[0] as Buffer;
    expect(JSON.parse(readyRaw.toString())).toEqual({ type: "ready" });
    socket.send(Buffer.from([0, 0, 12, 0]));
    const partialRaw = (await once(socket, "message"))[0] as Buffer;
    expect(JSON.parse(partialRaw.toString())).toEqual({ type: "partial", text: "Stopp" });
    socket.send(JSON.stringify({ type: "finish" }));
    const finalRaw = (await once(socket, "message"))[0] as Buffer;
    expect(JSON.parse(finalRaw.toString())).toEqual({ type: "final", text: "Stopp", engine: "Nemotron 3.5 ASR Streaming" });
    expect(forwardedAudio).toBe(4);
    expect(sessions.list()).toHaveLength(0);
    socket.close();
    const replay = new WebSocket(`ws://127.0.0.1:${address.port}/api/stt/stream?ticket=${ticket}`);
    const [code] = await once(replay, "close");
    expect(code).toBe(4401);

    streamDelta = "x".repeat(50_000);
    const nextTicket = await app.inject({ method: "POST", url: "/api/stt/stream-ticket", headers: { authorization: `Bearer ${human}` } });
    const oversized = new WebSocket(`ws://127.0.0.1:${address.port}/api/stt/stream?ticket=${(nextTicket.json() as { ticket: string }).ticket}`);
    await once(oversized, "open");
    await once(oversized, "message"); // ready
    oversized.send(Buffer.from([0, 0]));
    const oversizedEvent = JSON.parse(((await once(oversized, "message"))[0] as Buffer).toString()) as { type: string; message?: string };
    expect(oversizedEvent.type).toBe("error");
    expect(oversizedEvent.message).toMatch(/Textgrenze/);
    const [oversizedCode] = await once(oversized, "close");
    expect(oversizedCode).toBe(1011);
  });

  // BUG-0439: `JSON.parse("null")` wirft nicht — der Zugriff auf `.type` tat es, als unbehandelte
  // Ausnahme im Socket-Listener, und beendete den Hub-Prozess. Beide Richtungen: das Diktat (PWA)
  // und die Erkennung. Fehler am Socket (1011 mit error-Event), nie im Prozess.
  it("ein `null`-Textframe scheitert am Socket und beendet den Hub nicht (BUG-0439)", { timeout: 15_000 }, async () => {
    await build(true, true);
    await app.listen({ host: "127.0.0.1", port: 0 });
    const address = app.server.address();
    if (!address || typeof address === "string") throw new Error("Hub test server did not bind");
    // Executor-Form: lib ist ES2023, `Promise.withResolvers` ist nicht typisiert.
    let reportCrash: (error: unknown) => void = () => undefined;
    const crash = new Promise<never>((_, reject) => { reportCrash = reject; });
    const trap = (error: unknown): void => { reportCrash(error); };
    process.on("uncaughtException", trap);
    try {
      const dictation = async (afterReady?: (socket: WebSocket) => void): Promise<{ events: unknown[]; code: number; reason: string }> => {
        const issued = await app.inject({ method: "POST", url: "/api/stt/stream-ticket", headers: { authorization: `Bearer ${human}` } });
        const { ticket } = issued.json() as { ticket: string };
        const socket = new WebSocket(`ws://127.0.0.1:${address.port}/api/stt/stream?ticket=${ticket}`);
        const events: unknown[] = [];
        const closed = new Promise<{ code: number; reason: string }>((resolve) => socket.on("close", (code, reason) => resolve({ code, reason: reason.toString() })));
        socket.on("message", (raw) => {
          events.push(JSON.parse(raw.toString()));
          if (events.length === 1) afterReady?.(socket);
        });
        await once(socket, "open");
        return { events, ...(await Promise.race([closed, crash])) };
      };
      expect(await dictation((socket) => socket.send("null"))).toEqual({ events: [{ type: "ready" }, { type: "error", message: "Ungültige Nachricht des Diktats." }], code: 1011, reason: "local STT stream failed" });
      upstreamFrame = "null";
      expect(await dictation()).toEqual({ events: [{ type: "error", message: "Ungültige Antwort der lokalen Streaming-Erkennung." }], code: 1011, reason: "local STT stream failed" });
    } finally {
      process.off("uncaughtException", trap);
    }
  });

  // BUG-0215: ein Diktat von ein, zwei Minuten ist ueblich — die Live-Woerter durften
  // nicht nach einer Minute ausgehen, und die Meldung muss die echte Grenze nennen.
  // BUG-0215: ein Mehr-Satz-Diktat ueberlebt die fruehere Ein-Minuten-Grenze. Der Test
  // sendet 61 Sekunden Rohaudio — knapp ueber der alten Grenze — in 0,25-s-Rahmen mit
  // Pausen, damit nicht die Pufferbremse (64 KB ungetrunkene Bytes) den Abbruch bewirkt.
  // Alle Waarten sind zeitlich begrenzt und die Socket-Codierung laeuft im finally: ein
  // haengender Test waere ein schlechter Beleg.
  it("einundsechzig Sekunden Diktat behalten ihre Live-Woerter (BUG-0215)", { timeout: 90_000 }, async () => {
    await build(true, true);
    // Der vorangehende Fall hintert die Teiltext-Groesse auf 5000 Zeichen; ohne das zurueck
    // zu setzen, wuerde hier die TEXTgrenze ausloesen — nicht die Dauer, um die es geht.
    streamDelta = "Stopp";
    const response = await app.inject({ method: "POST", url: "/api/stt/stream-ticket", headers: { authorization: `Bearer ${human}` } });
    expect(response.statusCode).toBe(201);
    const { ticket } = response.json() as { ticket: string };
    await app.listen({ host: "127.0.0.1", port: 0 });
    const address = app.server.address();
    if (!address || typeof address === "string") throw new Error("Hub test server did not bind");
    const socket = new WebSocket(`ws://127.0.0.1:${address.port}/api/stt/stream?ticket=${ticket}`);
    // Der Hoerer haengt VOR dem Senden: eine Endmeldung, die waehrend des Stauens laeuft,
    // darf nicht ins Leere laufen (dann haengt der Test nur, statt zu berichten).
    const endEvent = new Promise<{ type: string; message?: string; text?: string }>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("keine Endmeldung binnen 60 Sekunden")), 60_000);
      socket.on("message", (raw: Buffer) => {
        const event = JSON.parse(raw.toString()) as { type: string; message?: string; text?: string };
        if (event.type === "final" || event.type === "error") {
          clearTimeout(timer);
          resolve(event);
        }
      });
      socket.on("close", (code, reason) => {
        clearTimeout(timer);
        reject(new Error(`Stream schloss vor der Endmeldung: code=${code} grund=${reason.toString()}`));
      });
    });
    try {
      await once(socket, "open");
      expect(JSON.parse(((await once(socket, "message"))[0] as Buffer).toString())).toEqual({ type: "ready" });
      const frame = Buffer.alloc(8_000, 0);
      const before = forwardedAudio;
      for (let at = 0; at < 244; at += 1) {
        socket.send(frame);
        // BUG-0440: an dem bremsen, was die Erkennung schon hat. Der Puffer des Clients sagt nichts über den
        // Ausgang des Hubs; staut der sich, bricht der Hub ab und der Test dreht auf dem toten Socket weiter.
        // BUG-0441: mit Frist — bleibt das Weiterreichen stehen, nennt der Fall die Zahlen statt stumm in die 90 s zu laufen.
        const staut = (): boolean => socket.readyState === WebSocket.OPEN && (at + 1) * frame.length - (forwardedAudio - before) > 32_000;
        for (const bis = Date.now() + 20_000; staut() && Date.now() < bis; ) {
          await new Promise((resolve) => setTimeout(resolve, 5));
        }
        expect(staut(), `Weiterreichen steht: ${(at + 1) * frame.length} Bytes gesendet, ${forwardedAudio - before} bei der Erkennung`).toBe(false);
        if (socket.readyState !== WebSocket.OPEN) break; // die Ablehnung darunter nennt den Grund
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
      socket.send(JSON.stringify({ type: "finish" }));
      const finalEvent = await endEvent;
      expect(finalEvent.type, `Abbruch bei ${JSON.stringify(finalEvent)}`).toBe("final");
      expect(String(finalEvent.text ?? "")).toBeTruthy();
    } finally {
      if (socket.readyState !== 3) socket.close();
      streamDelta = "Stopp";
    }
  });

  it("denies ticket issuance to agents and advertises streaming only when configured", async () => {
    await build(true, true);
    const status = await app.inject({ method: "GET", url: "/api/stt", headers: { authorization: `Bearer ${human}` } });
    expect(status.json()).toMatchObject({ streaming: true });
    expect((await app.inject({ method: "POST", url: "/api/stt/stream-ticket", headers: { authorization: `Bearer ${agent}` } })).statusCode).toBe(403);
  });

  it("fails loud: no recogniser 501, no recording 400, unreadable audio 422, recogniser down 502", async () => {
    await build(false);
    expect((await app.inject({ method: "GET", url: "/api/stt", headers: { authorization: `Bearer ${human}` } })).json()).toEqual({ available: false, streaming: false, reason: "keine lokale Spracherkennung konfiguriert" });
    expect((await post(human, wav(500))).statusCode).toBe(501);
    await app.close();
    await sessions.shutdown();
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    await build(true);
    expect((await post(human, Buffer.alloc(10))).statusCode).toBe(400);
    expect((await post(human, Buffer.alloc(4000, 7), "audio/webm")).statusCode).toBe(422);
    upstream = { status: 500, body: { error: "boom" } };
    const down = await post(human, wav(500));
    expect(down.statusCode).toBe(502);
    expect(down.json().error).toMatch(/bitte tippen/);
  });

  it("project names become vocabulary, spoken and written alike", () => {
    expect(projectVocabulary(["/home/x/AncientVoid", "/srv/custom-rag/", "/a/b/AncientVoid", "/x"])).toBe("AncientVoid, custom-rag");
  });
});
