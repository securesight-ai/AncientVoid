import { describe, expect, it, vi } from "vitest";
import type { DesktopApp, DesktopAppStart } from "@ancientvoid/contracts";
import { createDesktopAppsHttpClient } from "../../../src/features/apps/infrastructure/desktop-api.ts";
import { sameTarget } from "../../../src/features/apps/domain/entries.ts";
import { parseApps, serializeApps } from "../../../src/features/apps/domain/parse.ts";
import { takeOverApps } from "../../../src/features/apps/domain/takeover.ts";
import { judgeEntry } from "../../../src/features/apps/domain/target.ts";
import type { DesktopAppEntry } from "../../../src/features/apps/domain/types.ts";
import type { Http } from "../../../src/shared/session/http.ts";

/** EPIC-P125 (ADR-0167): die Variante `desktop` der Geräteliste, die Übernahme aus dem Starter und der Weg zum Hub. */
const ICONS = ["browser", "code", "terminal"];
const UUID = "11111111-1111-4111-8111-111111111111";
const desktop = { id: UUID, name: "Google Maps", icon: "browser", visible: true, kind: "desktop", desktopId: "Google Maps" } as const;

describe("Geräteliste: Variante desktop", () => {
  it("liest und schreibt einen Starter-Eintrag mit Leerzeichen in der Kennung", () => {
    const loaded = parseApps(JSON.stringify({ version: 1, entries: [desktop] }), { icons: ICONS });
    expect(loaded).toEqual({ status: "ok", entries: [desktop], defects: [], notices: [] });
    expect(serializeApps([desktop], { icons: ICONS })).toBe(JSON.stringify({ version: 1, entries: [desktop] }));
  });

  it("eine Kennung, die der Hub nicht annimmt, ist ein gemeldeter Mangel; ein fremdes Feld macht die Variante mehrdeutig", () => {
    expect(parseApps(JSON.stringify({ version: 1, entries: [{ ...desktop, desktopId: "../x" }] }), { icons: ICONS }).defects).toEqual([{ index: 0, reason: "desktop" }]);
    expect(parseApps(JSON.stringify({ version: 1, entries: [{ ...desktop, desktopId: "-schalter" }] }), { icons: ICONS }).defects).toEqual([{ index: 0, reason: "desktop" }]);
    expect(parseApps(JSON.stringify({ version: 1, entries: [{ ...desktop, url: "https://example.org" }] }), { icons: ICONS }).defects).toEqual([{ index: 0, reason: "field" }]);
    expect(serializeApps([{ ...desktop, desktopId: "" }], { icons: ICONS })).toBeNull();
  });

  it("gleiche Kennung ist dasselbe Ziel; die Zielprüfung der Regel 3 greift nicht", () => {
    expect(sameTarget(desktop, { ...desktop, name: "Karten", icon: "code" })).toBe(true);
    expect(sameTarget(desktop, { ...desktop, desktopId: "zen" })).toBe(false);
    expect(judgeEntry(desktop, { embedOrigins: [], hubOrigin: "https://hub.example" })).toEqual({ kind: "desktop" });
  });
});

describe("takeOverApps", () => {
  const apps: DesktopApp[] = [
    { id: "zen", name: "Zen", comment: null, icon: null, kind: "webapp" },
    { id: "nvim", name: "Neovim", comment: null, icon: null, kind: "terminal" },
    { id: "kalch", name: "Rechner", comment: null, icon: null, kind: "app" },
    { id: "lang", name: "x".repeat(80), comment: null, icon: null, kind: "app" },
  ];
  const deps = { newId: () => UUID, iconOf: (kind: DesktopApp["kind"]) => ({ webapp: "browser", terminal: "terminal", app: "code" })[kind] };
  const taken: DesktopAppEntry = { id: "22222222-2222-4222-8222-222222222222", name: "Mein Zen", icon: "code", visible: false, kind: "desktop", desktopId: "zen" };

  it("übernimmt die Gewählten mit Name, Symbol der Art und eigener Kennung", () => {
    expect(takeOverApps([], apps, ["zen", "nvim", "kalch"], deps)).toEqual([
      { id: UUID, name: "Zen", icon: "browser", visible: true, kind: "desktop", desktopId: "zen" },
      { id: UUID, name: "Neovim", icon: "terminal", visible: true, kind: "desktop", desktopId: "nvim" },
      { id: UUID, name: "Rechner", icon: "code", visible: true, kind: "desktop", desktopId: "kalch" },
    ]);
  });

  it("was schon übernommen ist, bleibt unangetastet; der Name hält die Grenze von 64 Zeichen", () => {
    expect(takeOverApps([taken], apps, ["zen", "lang"], deps)).toEqual([{ id: UUID, name: "x".repeat(64), icon: "code", visible: true, kind: "desktop", desktopId: "lang" }]);
  });
});

describe("Weg zum Hub (createDesktopAppsHttpClient)", () => {
  const api = vi.fn<(path: string, init?: RequestInit) => Promise<unknown>>();
  const apiResponse = vi.fn<(path: string, init?: RequestInit) => Promise<Response>>();
  const http = { api, apiResponse } as unknown as Http;
  const started: DesktopAppStart = { ok: true, app: { id: "Google Maps", name: "Google Maps", comment: null, icon: null, kind: "webapp" } };

  it("liest den Starter und startet mit der kodierten Kennung, ohne Körper", async () => {
    api.mockResolvedValueOnce({ available: true, apps: [] });
    const client = createDesktopAppsHttpClient(http);
    expect(await client.state()).toEqual({ available: true, apps: [] });
    expect(api).toHaveBeenLastCalledWith("/api/apps/desktop");
    api.mockResolvedValueOnce(started);
    expect(await client.start("Google Maps")).toEqual(started);
    expect(api).toHaveBeenLastCalledWith("/api/apps/desktop/Google%20Maps/start", { method: "POST" });
  });

  it("T125.5: das Symbol kommt als Datei mit der kodierten Kennung; ohne Symbol bleibt es bei null", async () => {
    const client = createDesktopAppsHttpClient(http);
    const blob = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: "image/png" });
    apiResponse.mockResolvedValueOnce(new Response(blob, { status: 200 }));
    expect(((await client.icon("Google Maps"))?.size)).toBe(4);
    expect(apiResponse).toHaveBeenLastCalledWith("/api/apps/desktop/Google%20Maps/icon");
    // Kein Symbol wirft in `apiResponse` (404 mit dem Satz des Hubs); ein Netzfehler ebenso — beides bleibt bei null.
    apiResponse.mockRejectedValueOnce(Object.assign(new Error("kein Symbol für diesen Eintrag"), { status: 404 }));
    expect(await client.icon("zen")).toBeNull();
    apiResponse.mockRejectedValueOnce(new Error("NetworkError"));
    expect(await client.icon("nvim")).toBeNull();
  });

  it("ein abgelehnter Start trägt seinen Grund: 404 fehlt, 501 ohne Starter, sonst gescheitert mit dem Text des Hubs", async () => {
    const client = createDesktopAppsHttpClient(http);
    const rejectWith = (error: unknown) => {
      api.mockRejectedValueOnce(error);
      return client.start("zen");
    };
    expect(await rejectWith(Object.assign(new Error("Nicht erlaubt"), { status: 404 }))).toEqual({ ok: false, reason: "not-found", detail: null });
    expect(await rejectWith(Object.assign(new Error("kein Starter"), { status: 501 }))).toEqual({ ok: false, reason: "unavailable", detail: null });
    expect(await rejectWith(Object.assign(new Error("failed"), { status: 500, detail: "kein Eintrag: zen" }))).toEqual({ ok: false, reason: "failed", detail: "kein Eintrag: zen" });
    expect(await rejectWith(new Error("NetworkError"))).toEqual({ ok: false, reason: "failed", detail: "NetworkError" });
  });
});
