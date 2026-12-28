/**
 * EPIC-P110 T110.7 (ADR-0173 §4): der Abzug der Peers. Der Home-Hub liest ihn beim Lesen bei jedem Host mit
 * eigenem Hub und legt ihn neben den Abzug der eigenen Sammler; scheitert der Abruf, bleibt der letzte gute
 * Stand mit Meldung.
 */
import { describe, expect, it, vi } from "vitest";
import type { NetzHostAbzug } from "@ancientvoid/contracts";
import type { NetzAbzugPort, NetzHostSicht, NetzPeer } from "../../../src/features/netz/application/ports.ts";
import { NOCH_KEIN_ABZUG } from "../../../src/features/netz/application/sicht.ts";
import { createNetzPeerAbzug } from "../../../src/features/netz/infrastructure/peer-abzug.ts";

const T0 = Date.UTC(2026, 11, 27, 3, 30);
const MIN = 60_000;
const STD = 3_600_000;
const iso = (ms: number): string => new Date(ms).toISOString();

const ANTWORT: NetzHostAbzug = {
  id: "hivemind",
  label: "hivemind",
  gesammeltUm: iso(T0),
  fehler: null,
  dienste: [
    { id: "tot.service", art: "unit", status: "failed", seit: iso(T0 - MIN), exitCode: null, beendet: null },
    { id: "alt", art: "container", status: "failed", seit: iso(T0 - 5_000), exitCode: 3, beendet: iso(T0 - 5_000) },
  ],
  raid: [{ name: "md2", ebene: "raid1", aktive: 1, mitglieder: 2, seit: iso(T0 - 24 * STD) }],
  stempel: [{ kennung: "nacht", zeit: iso(T0 - STD), bytes: 12, inhalt: null, fehler: null }],
  sollFehltSeit: [{ dienst: "Agent-Bus", seit: iso(T0 - 2 * STD) }],
};

const KEIN: NetzHostSicht = { gesammeltUm: null, fehler: NOCH_KEIN_ABZUG, dienste: [], sockets: [], raid: [], stempel: [], meldungen: [] };
const LOKAL: NetzHostSicht = { ...KEIN, gesammeltUm: iso(T0), fehler: null };
const lokal = (): NetzAbzugPort => ({ hosts: () => ["omarchy"], host: (id) => (id === "omarchy" ? LOKAL : KEIN), leseBefunde: () => [], nacht: () => null, sollFehltSeit: () => null });
const peer = (hostId = "hivemind"): NetzPeer => ({ hostId, url: "http://peer.local/", token: "fleet-token" });
const antwort = (body: unknown, status = 200) => vi.fn(async () => new Response(JSON.stringify(body), { status }));

let jetzt = T0 + 1_000;
const werk = (holen: unknown, peers: { peers(): readonly NetzPeer[] } = { peers: () => [peer()] }) =>
  createNetzPeerAbzug(lokal(), peers, { intervalSec: 60, fetch: holen as typeof fetch, now: () => jetzt });

describe("Abzug der Peers (EPIC-P110 T110.7)", () => {
  it("ohne Peers ist es der lokale Port allein; ein später gekoppelter Peer erscheint mit dem nächsten Lesen", async () => {
    const fetch = antwort(ANTWORT);
    let liste: readonly NetzPeer[] = [];
    const w = werk(fetch, { peers: () => liste });
    await w.abrufen();
    expect(w.abzug.hosts()).toEqual(["omarchy"]);
    expect(fetch).not.toHaveBeenCalled();
    liste = [peer()];
    await w.abrufen();
    expect(w.abzug.hosts()).toEqual(["omarchy", "hivemind"]);
    expect(w.abzug.host("hivemind")?.fehler).toBeNull();
  });

  it("vor dem ersten Abruf steht der Peer als „noch kein Abzug“ da, danach mit seinem Abzug — ohne Rechenzeit und Ports", async () => {
    const fetch = antwort(ANTWORT);
    const w = werk(fetch);
    expect(w.abzug.hosts()).toEqual(["omarchy", "hivemind"]);
    expect(w.abzug.host("hivemind")).toEqual(KEIN);
    await w.abrufen();
    expect(w.abzug.host("hivemind")).toEqual({
      gesammeltUm: iso(T0),
      fehler: null,
      dienste: [
        { id: "tot.service", art: "unit", name: "tot.service", status: "failed", seitMs: T0 - MIN, ramBytes: null, cpuPercent: null, exitCode: null, beendetMs: null },
        { id: "alt", art: "container", name: "alt", status: "failed", seitMs: T0 - 5_000, ramBytes: null, cpuPercent: null, exitCode: 3, beendetMs: T0 - 5_000 },
      ],
      sockets: [],
      raid: [{ name: "md2", ebene: "raid1", aktive: 1, mitglieder: 2, defekt: true, seitMs: T0 - 24 * STD }],
      stempel: [{ kennung: "nacht", zeitMs: T0 - STD, bytes: 12, inhalt: null, fehler: null }],
      meldungen: [],
    });
    expect(w.abzug.sollFehltSeit("hivemind", "Agent-Bus")).toBe(T0 - 2 * STD);
    expect(w.abzug.sollFehltSeit("hivemind", "Web")).toBeNull();
    // Der Pfad ohne doppelten Schrägstrich, das Fleet-Token als Leserecht.
    expect(fetch).toHaveBeenCalledWith("http://peer.local/api/netz/abzug", expect.objectContaining({ headers: { authorization: "Bearer fleet-token" } }));
  });

  it("ein frischer Abzug wird nicht neu gelesen, ein veralteter wird geholt", async () => {
    const fetch = antwort(ANTWORT);
    const w = werk(fetch);
    await w.abrufen();
    await w.abrufen();
    expect(fetch).toHaveBeenCalledTimes(1);
    jetzt += MIN;
    await w.abrufen();
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("ein hängender Abruf hält das Lesen aus und stapelt sich nicht — auch wenn zwei gleichzeitig lesen", async () => {
    let loesen!: () => void;
    const fetch = vi.fn(() => new Promise<Response>((aufloesen) => void (loesen = () => aufloesen(new Response(JSON.stringify(ANTWORT), { status: 200 })))));
    const w = werk(fetch);
    let erledigt = false;
    const beide = Promise.all([w.abrufen(), w.abrufen()]).then(() => void (erledigt = true));
    await new Promise<void>((aufloesen) => setImmediate(aufloesen));
    expect([erledigt, fetch.mock.calls.length]).toEqual([false, 1]);
    loesen();
    await beide;
    expect(w.abzug.host("hivemind")?.fehler).toBeNull();
  });

  it("was die eigenen Sammler halten, gilt — auch wenn ein Peer denselben Namen trüge", async () => {
    const w = werk(antwort(ANTWORT), { peers: () => [peer("omarchy")] });
    await w.abrufen();
    expect(w.abzug.hosts()).toEqual(["omarchy"]);
    expect(w.abzug.host("omarchy")).toEqual(LOKAL);
    expect(w.abzug.sollFehltSeit("omarchy", "Agent-Bus")).toBeNull();
  });

  it("ein Peer mit alter Version, nicht erreichbar oder in fremder Form: Meldung statt Abzug, der letzte gute bleibt", async () => {
    const fetch = antwort(ANTWORT);
    const w = werk(fetch);
    await w.abrufen();
    jetzt += MIN;
    fetch.mockImplementation(async () => new Response("nicht gefunden", { status: 404 }));
    await w.abrufen();
    expect(w.abzug.host("hivemind")).toMatchObject({ fehler: "Version zu alt — Hub auf diesem Host aktualisieren", gesammeltUm: iso(T0), dienste: [{ id: "tot.service" }, { id: "alt" }] });
    for (const [scheitern, meldung] of [
      [async () => {
        throw new TypeError("fetch failed");
      }, "nicht erreichbar"],
      [async () => new Response("Willkommen", { status: 200 }), "unbekanntes Antwortformat"],
      [async () => new Response("", { status: 502 }), "HTTP 502"],
    ] as const) {
      jetzt += MIN;
      fetch.mockImplementation(scheitern);
      await w.abrufen();
      expect(w.abzug.host("hivemind")).toMatchObject({ fehler: meldung, gesammeltUm: iso(T0), dienste: [{ id: "tot.service" }, { id: "alt" }] });
    }
  });

  it("scheitert schon der erste Abruf, steht die Meldung da — nicht „noch kein Abzug“", async () => {
    const w = werk(
      vi.fn(async () => {
        throw new TypeError("fetch failed");
      }),
    );
    await w.abrufen();
    expect(w.abzug.host("hivemind")).toEqual({ ...KEIN, fehler: "nicht erreichbar" });
    expect(w.abzug.sollFehltSeit("hivemind", "Agent-Bus")).toBeNull();
  });
});
