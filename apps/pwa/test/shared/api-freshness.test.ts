import { describe, expect, it } from "vitest";

/**
 * K10 (BUG, gemeldet 2026-11-12): „Daten vom … (offline)" blieb dauerhaft stehen.
 * Ursache: der Badge verschwand nur beim „online"-Event des Browsers — ist das Netz
 * an, der Hub aber unreachable, feuert das nie. Seit dem Fix sagt eine erfolgreiche
 * Antwort ohne Cache-Marker der UI ebenfalls: Daten sind live.
 * P101 T101.12: Modul-Abonnenten statt document-CustomEvent.
 */
const seen: { kind: string; cachedAt?: string }[] = [];

const { announceDataFreshness, subscribeFreshness } = await import("../../src/shared/session/freshness.ts");
subscribeFreshness((next) => {
  seen.push(next.kind === "stale" ? { kind: next.kind, cachedAt: next.cachedAt } : { kind: next.kind });
});

const res = (status: number, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify({}), { status, headers });

describe("announceDataFreshness (Offline-Badge)", () => {
  it("Browser-Cache-Antwort meldet stale mit dem gespeicherten Zeitpunkt", () => {
    seen.length = 0;
    announceDataFreshness(res(200, { "X-AncientVoid-Cached-At": "2026-11-12T07:22:48.000Z" }));
    expect(seen).toEqual([{ kind: "stale", cachedAt: "2026-11-12T07:22:48.000Z" }]);
  });

  it("erfolgreiche Live-Antwort meldet fresh — der Badge muss verschwinden", () => {
    seen.length = 0;
    announceDataFreshness(res(200));
    expect(seen).toEqual([{ kind: "fresh" }]);
  });

  it("fehlgeschlagene Antwort (offline, kein Cache) meldet gar nichts", () => {
    seen.length = 0;
    announceDataFreshness(res(503));
    expect(seen).toEqual([]);
  });
});
