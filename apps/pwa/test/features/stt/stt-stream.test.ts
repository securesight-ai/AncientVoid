import { describe, expect, it } from "vitest";

/**
 * ADR-0195: Die eigene Erkennung schickt bei jedem Versuch den ganzen Text der Aufnahme.
 * Hinge die App diesen Text einfach an, stünde jeder Satz mehrfach in der Eingabe — genau das
 * war der Fehler, den der laufende Mitschreib-Weg mit sich gebracht hätte.
 */

class FakeAudioNode {
  port = { onmessage: null as null | ((event: { data: ArrayBuffer }) => void) };
  connect(): void {}
  disconnect(): void {}
}

class FakeAudioContext extends FakeAudioNode {
  sampleRate = 16_000;
  destination = {};
  audioWorklet = { addModule: async () => undefined };
  createMediaStreamSource(): FakeAudioNode { return new FakeAudioNode(); }
  async close(): Promise<void> {}
}

class FakeSocket {
  static readonly OPEN = 1;
  readyState = FakeSocket.OPEN;
  binaryType = "";
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: (() => void) | null = null;
  bufferedAmount = 0;
  sent: unknown[] = [];
  constructor(public url: string) { sockets.push(this); }
  send(data: unknown): void { this.sent.push(data); }
  close(): void { this.readyState = 3; }
  emit(event: unknown): void { this.onmessage?.({ data: JSON.stringify(event) }); }
}

let sockets: FakeSocket[] = [];

function stubBrowser(): void {
  sockets = [];
  Object.assign(globalThis, {
    AudioContext: FakeAudioContext,
    AudioWorkletNode: FakeAudioNode,
    WebSocket: FakeSocket,
  });
}

const hub = { sttStreamTicket: async () => ({ ticket: "t1" }), sttStreamUrl: () => "ws://hub/stt" };

async function openStream(onPartial: (text: string) => void) {
  const { LocalSttStream } = await import("../../../src/features/stt/infrastructure/stt-stream.ts");
  const stream = new LocalSttStream(hub as never, onPartial, () => undefined);
  const started = stream.start({ getAudioTracks: () => [] } as never);
  // Der Verbindungs-aufbau laeuft ueber mehrere Mikroaufgaben (Modul, Ticket, Socket).
  await new Promise((resolve) => setTimeout(resolve, 0));
  const socket = sockets[0]!;
  socket.emit({ type: "ready" });
  await started;
  return { stream, socket };
}

describe("LocalSttStream", () => {
  it("ersetzt die Vorschau der eigenen Erkennung, statt sie anzuhängen", async () => {
    stubBrowser();
    const seen: string[] = [];
    const { socket } = await openStream((text) => seen.push(text));
    socket.emit({ type: "partial", text: "Hallo", replace: true });
    socket.emit({ type: "partial", text: "Hallo zusammen", replace: true });
    socket.emit({ type: "partial", text: "Hallo zusammen, wie geht es", replace: true });
    expect(seen).toEqual(["Hallo", "Hallo zusammen", "Hallo zusammen, wie geht es"]);
  });

  it("hängt Stücke des Streaming-Dienstes weiter an", async () => {
    stubBrowser();
    const seen: string[] = [];
    const { socket } = await openStream((text) => seen.push(text));
    socket.emit({ type: "partial", text: "Hallo" });
    socket.emit({ type: "partial", text: " zusammen" });
    expect(seen).toEqual(["Hallo", "Hallo zusammen"]);
  });

  it("gibt den endgültigen Text unverändert weiter", async () => {
    stubBrowser();
    const seen: string[] = [];
    const { stream, socket } = await openStream((text) => seen.push(text));
    socket.emit({ type: "partial", text: "Hallo zusammen", replace: true });
    const done = stream.finish();
    // Der App-Schritt „fertig“ schickt erst seinen Auftrag los, dann antwortet der Hub.
    await new Promise((resolve) => setTimeout(resolve, 0));
    socket.emit({ type: "final", text: "Hallo zusammen.", engine: "Cohere Transcribe 2" });
    await expect(done).resolves.toMatchObject({ text: "Hallo zusammen.", engine: "Cohere Transcribe 2" });
    expect(seen).toEqual(["Hallo zusammen"]);
  });
});
