/**
 * BUG-0376: Der Stopp-Schritt des Team-Listeners hält ein Peer, das den Close-Frame nicht
 * beantwortet, nicht aus — derselbe Stopp-Schritt mit Frist wie das App-Schließen (BUG-0374).
 * Echter TLS-1.3-Listener auf Loopback (ADR-0118); nur die Frist läuft über die gefälschte Uhr.
 * Eigene Datei: `link.integration.test.ts` ist für den Modul-Umzug eingefroren (Regel 6).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { defaultTeamIo } from "../../../src/features/team/index.ts";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { connect as tlsConnect, type TLSSocket } from "node:tls";
import WebSocket from "ws";
import type { TeamPeerPin } from "@ancientvoid/contracts";
import { closeBounded } from "../../../src/composition/lifecycle.ts";
import { loadOrCreateTeamIdentity, spkiSha256Hex } from "../../../src/features/team/application/identity.ts";
import { TEAM_PATH, teamClientTlsOptions, type TeamTlsMaterial } from "../../../src/features/team/application/link.ts";
import { startTeamListener, type TeamListener } from "../../../src/features/team/presentation/team-listener.ts";

const io = defaultTeamIo();

const material = (dir: string): Promise<TeamTlsMaterial> =>
  loadOrCreateTeamIdentity(dir, io).then((f) => ({ identity: f.identity, privateKey: f.privateKey, publicKey: f.publicKey }));

function pinOf(m: TeamTlsMaterial, port: number): TeamPeerPin {
  return {
    instanceId: m.identity.instanceId,
    spkiSha256: spkiSha256Hex(io, m.publicKey),
    certPem: m.identity.certPem,
    address: "127.0.0.1",
    port,
    state: "disconnected",
    pinnedAt: new Date().toISOString(),
  };
}

/** Wie der Dialer, nur mit dem Socket in der Hand — für einen Peer, das nach dem Öffnen nichts mehr liest. */
function dial(material: TeamTlsMaterial, pin: TeamPeerPin, port: number): WebSocket {
  const tls = teamClientTlsOptions(io, material, pin);
  const ws = new WebSocket(`wss://127.0.0.1:${port}${TEAM_PATH}`, {
    handshakeTimeout: 5000,
    perMessageDeflate: false,
    maxPayload: 64 * 1024,
    createConnection: (): TLSSocket => tlsConnect({ ...tls, host: "127.0.0.1", port, servername: undefined }),
  });
  ws.on("error", () => undefined);
  return ws;
}

describe("BUG-0376 — Team-Listener schließt beim Stopp mit Frist", () => {
  let root: string;
  let server: TeamTlsMaterial;
  let client: TeamTlsMaterial;
  let listener: TeamListener | undefined;

  afterEach(async () => {
    vi.useRealTimers();
    await listener?.close().catch(() => undefined);
    listener = undefined;
    if (root) rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  async function verbunden(stumm: boolean): Promise<WebSocket> {
    root = mkdtempSync(join(tmpdir(), "av-bug0376-"));
    server = await material(join(root, "a"));
    client = await material(join(root, "b"));
    listener = await startTeamListener({ io, address: "127.0.0.1", port: 0, material: server, pins: [pinOf(client, 0)], onLink: () => undefined });
    const ws = dial(client, pinOf(server, listener.port), listener.port);
    await once(ws, "open");
    if (stumm) (ws as unknown as { _socket: { pause(): void } })._socket.pause();
    return ws;
  }

  it("ein antwortender Peer: zu, ohne Meldung", async () => {
    const ws = await verbunden(false);
    try {
      const warn = vi.fn();
      await closeBounded("teamListener", () => listener!.close(), warn).stop();
      expect(warn).not.toHaveBeenCalled();
    } finally {
      ws.terminate();
    }
  });

  it("ein Peer, das den Close-Frame nicht beantwortet, hält den Stopp nach der Frist nicht auf", async () => {
    const ws = await verbunden(true);
    try {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      const warn = vi.fn();
      const stopped = closeBounded("teamListener", () => listener!.close(), warn).stop();
      await vi.advanceTimersByTimeAsync(1_999);
      expect(warn).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      await stopped;
      expect(warn).toHaveBeenCalledExactlyOnceWith("teamListener: nicht innerhalb der Frist geschlossen — der Stopp geht weiter", {
        fristMs: 2_000,
      });
    } finally {
      ws.terminate();
    }
  });
});
