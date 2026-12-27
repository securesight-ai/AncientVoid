import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSessionHttpClient } from "../../../src/features/session/infrastructure/api.ts";
import { appHttp } from "../../../src/shared/session/http.ts";
import { stubBrowser } from "./hook-frame.ts";

/**
 * BUG-0446 (ADR-0155 §5, K10): der Stand der Zweitmeinung nach einem Kaltstart ohne Verbindung. Der Service
 * Worker liefert dann die zuletzt gespeicherte Projektion und nennt ihre Speicherzeit — der Stand der Quelle
 * entsteht daraus mit genau dieser Zeit, nicht mit der Uhr des Geräts.
 */
const GESPEICHERT = "2026-12-23T12:55:37.000Z";
const STEIGEND = {
  requests: [
    {
      requestId: "so-1",
      state: "gestartet",
      request: { requestId: "so-1", sourceSessionId: "quelle-1", kind: "message", subject: { seq: 4 }, adapter: "claude", model: null, blind: false, contentHash: "hash", actor: "du", createdAt: GESPEICHERT },
      targetSessionId: "ziel-1",
      result: null,
      reason: null,
      late: 0,
    },
  ],
  unknown: 0,
  unreadable: 0,
};

describe("Stand der Zweitmeinung: Kaltstart ohne Verbindung (BUG-0446)", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", { getItem: (k: string) => (k === "ancientvoid.token" ? "test-token" : null) });
    stubBrowser(false);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("eine vom Service Worker gespeicherte Antwort ergibt den Stand mit der Zeit ihrer Speicherung, ohne Fehler", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify(STEIGEND), { status: 200, headers: { "content-type": "application/json", "X-AncientVoid-Cached-At": GESPEICHERT } })),
    );
    const stand = createSessionHttpClient(appHttp).secondOpinionStand("quelle-1");
    const abmelden = stand.subscribe(() => undefined);
    try {
      await stand.refresh();
      expect(stand.getLinks().map((link) => link.state)).toEqual(["gestartet"]);
      expect(stand.getMeta()).toMatchObject({ fetchedAt: GESPEICHERT, error: null });
    } finally {
      abmelden();
    }
  });
});
