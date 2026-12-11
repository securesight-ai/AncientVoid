/**
 * BUG-0374: Der Widerrufs-Check eines Tail-Sockets überlebt das Schließen der App nicht.
 * Beim Hub-Stopp lief der 2-s-Timer weiter, nachdem die Datenbank schon zu war — `hasHash`
 * traf eine geschlossene DB, die ungefangene Ausnahme beendete den Hub mit Exit 1.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import Fastify, { type FastifyInstance, type FastifyRequest } from "fastify";
import type { WebSocket } from "ws";
import { HubDatabase } from "../../../src/composition/db.ts";
import { wireIdentity } from "../../../src/composition/identity.ts";
import { hashToken } from "../../../src/features/identity/application/token-hash.ts";
import { TailAccess } from "../../../src/features/sessions/presentation/tail-access.ts";

/** ADR-0017: der Widerrufs-Check läuft alle zwei Sekunden. */
const TOKEN_RECHECK_MS = 2_000;

/** Ein Socket, dessen Close-Handshake offen bleibt — beim Hub-Stopp der Regelfall. */
function openSocket() {
  const close = vi.fn();
  let onClosed: (() => void) | undefined;
  const socket = {
    close,
    once: (event: string, listener: () => void) => {
      if (event === "close") onClosed = listener;
    },
  };
  return { socket: socket as unknown as WebSocket, close, closed: () => onClosed?.() };
}

describe("TailAccess — Widerrufs-Check und Lebenszyklus der App (BUG-0374)", () => {
  async function setup() {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const db = new HubDatabase(":memory:");
    const tokens = wireIdentity(db).tokens;
    const token = tokens.issue("tail-device").token;
    const app: FastifyInstance = Fastify();
    const access = new TailAccess(app, tokens);
    const req = { query: {}, authenticatedTokenHash: hashToken(token) } as FastifyRequest;
    return {
      app, db, tokens, access, req,
      cleanup: () => app.close(),
    };
  }

  afterEach(() => {
    vi.useRealTimers();
  });

  it("nimmt einen authentifizierten Socket an und prüft dessen Token weiter", async () => {
    const { access, req, tokens, cleanup } = await setup();
    const { socket, close } = openSocket();
    try {
      expect(access.authorize(socket, req)).toBe(true);
      expect(vi.getTimerCount()).toBe(1);

      vi.advanceTimersByTime(TOKEN_RECHECK_MS - 1);
      expect(close).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(close).not.toHaveBeenCalled();

      tokens.revoke("tail-device");
      vi.advanceTimersByTime(TOKEN_RECHECK_MS);
      expect(close).toHaveBeenCalledWith(4401, "token revoked");
    } finally {
      await cleanup();
    }
  });

  it("lässt den Check mit dem Socket enden", async () => {
    const { access, req, cleanup } = await setup();
    const { socket, closed } = openSocket();
    try {
      access.authorize(socket, req);
      closed();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      await cleanup();
    }
  });

  it("beendet den Check, sobald die App schließt — auch wenn der Socket noch offen ist", async () => {
    const { app, db, access, req, cleanup } = await setup();
    const { socket, close } = openSocket();
    try {
      access.authorize(socket, req);
      await app.close();

      // Reihenfolge des Hub-Stopps: erst die App, dann die Datenbank.
      db.close();
      expect(() => vi.advanceTimersByTime(TOKEN_RECHECK_MS * 2)).not.toThrow();
      expect(vi.getTimerCount()).toBe(0);
      expect(close).not.toHaveBeenCalled();
    } finally {
      await cleanup();
    }
  });

  it("weist einen Socket ohne gültiges Token ab, ohne einen Check zu starten", async () => {
    const { access, cleanup } = await setup();
    const { socket, close } = openSocket();
    try {
      expect(access.authorize(socket, { query: {}, authenticatedTokenHash: hashToken("fremd") } as FastifyRequest)).toBe(false);
      expect(close).toHaveBeenCalledWith(4401, "invalid or expired tail ticket");
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      await cleanup();
    }
  });
});
