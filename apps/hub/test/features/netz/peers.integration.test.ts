/**
 * EPIC-P110 T110.7 (ADR-0173 §4): Hosts mit eigenem Hub im Cockpit. Jeder Hub liefert seinen Abzug unter
 * `GET /api/netz/abzug`; der Home-Hub liest ihn beim Lesen und bewertet ihn nach eigenem Soll.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { NetzDiensteReport, NetzHostAbzug, NetzStateReport } from "@ancientvoid/contracts";
import { ABZUG } from "../../support/netz-abzug.ts";
import { configuredHostId, netzRoutenWerkzeug, quelle } from "../../support/netz-routes.ts";
import type { NetzSoll } from "../../../src/features/netz/application/ports.ts";

const { cleanup, aufraeumen, hub, lager } = netzRoutenWerkzeug();
afterEach(aufraeumen);
afterEach(() => vi.useRealTimers());

const T0 = Date.UTC(2026, 11, 27, 3, 30);
const MIN = 60_000;
const STD = 3_600_000;
const TAG = 24 * STD;
const iso = (ms: number): string => new Date(ms).toISOString();
const STEMPEL_MS = 1_796_000_000_000;

const soll: NetzSoll = {
  stand: "2026-12-28",
  hosts: [
    { id: "omarchy", label: "omarchy" },
    { id: "hivemind", label: "hivemind" },
  ],
  backups: [
    { id: "heim-lokal", host: "omarchy", taktSec: 86_400 },
    { id: "heim-hivemind", host: "hivemind", taktSec: 86_400 },
  ],
  dienste: [
    { host: "hivemind", name: "Agent-Bus", beschreibung: "", pruefung: { port: 18799 } },
    { host: "omarchy", name: "Fehlt", beschreibung: "", pruefung: { unit: "fehlt.service" } },
  ],
};
const abzugMitStempel = ABZUG.replace("@@ logs/journal", `@@ stempel/heim-lokal\nzeit=${STEMPEL_MS / 1000}\ngroesse=41\nstand-7\n@@ logs/journal`);

/** Was der Hub auf hivemind unter `/api/netz/abzug` liefern würde. */
const peerAntwort: NetzHostAbzug = {
  id: "hivemind",
  label: "hivemind",
  gesammeltUm: iso(T0),
  fehler: null,
  dienste: [{ id: "tot.service", art: "unit", status: "failed", seit: iso(T0 - MIN), exitCode: null, beendet: null }],
  raid: [{ name: "md2", ebene: "raid1", aktive: 1, mitglieder: 2, seit: iso(T0 - TAG) }],
  stempel: [{ kennung: "heim-hivemind", zeit: iso(T0 - STD), bytes: 12, inhalt: null, fehler: null }],
  sollFehltSeit: [{ dienst: "Agent-Bus", seit: iso(T0 - 2 * STD) }],
};
const hivemind = { peers: () => [{ hostId: "hivemind", url: "http://hivemind.local/", token: "fleet-token" }] };

/** Was der Hub auf hivemind unter `/api/hostmetrics` liefert — die Schnittstelle gibt es seit EPIC-P81, auch bei älteren Peers. */
const punkt = (key: string, value: number) => ({ key, group: key.split(":")[0]!, device: "", label: key, unit: "", value, reason: null, source: "test", powerDomain: null });
const peerHost = { id: "hivemind-selbst", label: "hivemind", kind: "hub", status: { ok: true }, ts: iso(T0), intervalSec: 5, summary: null, spark: [], today: null };
function messwertAntwort(url: string): Response | null {
  const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
  if (url.includes("/api/hostmetrics/history")) return json({ key: new URL(url).searchParams.get("key"), range: "7d", stepSec: 3600, points: [], days: [] });
  if (url.includes("/api/hostmetrics/host")) {
    return json({ host: peerHost, sample: { ts: iso(T0), points: [punkt("fs:/srv:used_percent", 71), punkt("memory:swap_used", 1), punkt("memory:swap_total", 4)], errors: [] } });
  }
  if (url.includes("/api/hostmetrics")) return json({ generatedAt: iso(T0), hosts: [peerHost] });
  return null;
}

/** Der Peer antwortet über die gestellte `fetch`; abgeräumt wird mit dem Test. Messwerte liefert er immer. */
function peerStellen(antwort: () => Response) {
  const fetch = vi.fn(async (url: string | URL) => messwertAntwort(String(url)) ?? antwort());
  vi.stubGlobal("fetch", fetch);
  cleanup.push(() => vi.unstubAllGlobals());
  return fetch;
}

const abzugAbrufe = (fetch: ReturnType<typeof peerStellen>) => fetch.mock.calls.filter(([url]) => String(url).endsWith("/api/netz/abzug")).length;

describe("Peers (EPIC-P110 T110.7, ADR-0173 §4)", () => {
  it("GET /api/netz/abzug: der eigene Abzug — Ist ohne Bewertung, mit Stempel und Beginn der Soll-Abweichung; Agenten dürfen lesen", async () => {
    // Der eigene Abzug steht unter der Kennung dieses Hubs — auf einem CI-Laufnehmer nicht „omarchy“.
    const ich = configuredHostId();
    // Auch das Soll dieses Hosts muss unter ihr stehen, sonst gibt es keine Abweichung zu melden.
    const eigenesSoll: NetzSoll = { ...soll, dienste: soll.dienste.map((d) => (d.host === "omarchy" ? { ...d, host: ich } : d)) };
    const { netz, sammler } = await lager([quelle(ich, [{ text: abzugMitStempel }])], eigenesSoll);
    await sammler.tick(ich);
    const h = await hub({ netz });
    expect((await h.anonyms("/api/netz/abzug")).statusCode).toBe(401);
    const res = await h.anonyms("/api/netz/abzug", "agent:leser");
    expect(res.statusCode).toBe(200);
    const abzug = NetzHostAbzug.parse(res.json());
    expect(abzug.id).toBe(ich);
    expect(abzug).toMatchObject({
      fehler: null,
      dienste: expect.arrayContaining([{ id: "bad.service", art: "unit", status: "failed", seit: "2026-12-28T10:13:53.000Z", exitCode: null, beendet: null }]),
      raid: [{ name: "md2", ebene: "raid1", aktive: 1, mitglieder: 2 }],
      stempel: [{ kennung: "heim-lokal", bytes: 41, inhalt: "stand-7", fehler: null }],
      sollFehltSeit: [{ dienst: "Fehlt" }],
    });
  });

  it("ein Peer: der Home-Hub liest seinen Abzug beim ersten Lesen und bewertet ihn nach eigenem Soll", async () => {
    const fetch = peerStellen(() => new Response(JSON.stringify(peerAntwort), { status: 200 }));
    const { netz, sammler } = await lager([quelle("omarchy", [{ text: ABZUG }])], soll, null, undefined, hivemind);
    // Die Daten dieses Falls stehen an einem eingefrorenen Tag; die Uhr des Berichts muss
    // dabeibleiben, sonst bewertet der Bericht sie nach der echten Tageszeit (wandert mit).
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(T0));
    await sammler.tick("omarchy");
    const h = await hub({ netz });
    // Erst das Lesen holt den Abzug — mit dem Fleet-Token als Leserecht.
    expect(fetch).not.toHaveBeenCalled();
    const dienste = NetzDiensteReport.parse((await h.dienste()).json());
    expect(fetch).toHaveBeenCalledWith("http://hivemind.local/api/netz/abzug", expect.objectContaining({ headers: { authorization: "Bearer fleet-token" } }));
    // Der Peer ist gelesen: `peers` steht nicht mehr unter den fehlenden Quellen, und kein zweites Lesen fragt ihn erneut.
    expect(dienste.fehlendeQuellen).toEqual([]);
    expect(dienste.hosts.find((x) => x.id === "hivemind")).toMatchObject({ gesammeltUm: iso(T0), fehler: null, dienste: [{ id: "tot.service", status: "failed", soll: null }] });
    const state = NetzStateReport.parse((await h.get()).json());
    expect(abzugAbrufe(fetch)).toBe(1);
    // Platten und Swap des Peers kommen über seine Messwerte (vorher stand hier „nicht gemeldet“).
    expect(state.fehlendeQuellen).not.toContain("peers");
    expect(state.hosts.find((x) => x.id === "hivemind")).toMatchObject({ disks: [{ mount: "/srv", usedPercent: 71 }], swapUsedPercent: 25 });
    // In der Reihenfolge des Berichts: Dienste, RAID, dann die Soll-Abweichungen; der Stempel des Peers steht bei den Backups.
    expect(state.hosts.find((x) => x.id === "hivemind")).toMatchObject({
      alarms: [
        { kind: "service_failed", level: "crit", subject: "tot.service", since: iso(T0 - MIN) },
        { kind: "raid_degraded", level: "crit", subject: "md2", since: iso(T0 - TAG) },
        { kind: "service_drift", level: "crit", subject: "Agent-Bus", since: iso(T0 - 2 * STD) },
      ],
      backups: [{ id: "heim-hivemind", lastOk: iso(T0 - STD) }],
    });
  });

  it("die Datenorte lesen den Peer genauso nach; eine alte Fassung dort steht mit Meldung in der Dienste-Liste, ohne Alarm", async () => {
    const fetch = peerStellen(() => new Response("nicht gefunden", { status: 404 }));
    const { netz, sammler } = await lager([quelle("omarchy", [{ text: ABZUG }])], soll, null, undefined, hivemind);
    await sammler.tick("omarchy");
    const h = await hub({ netz });
    expect((await h.datenorte()).statusCode).toBe(200);
    expect(abzugAbrufe(fetch)).toBe(1);
    const dienste = NetzDiensteReport.parse((await h.dienste()).json());
    expect(dienste.hosts.find((x) => x.id === "hivemind")).toMatchObject({ fehler: "Version zu alt — Hub auf diesem Host aktualisieren", dienste: [] });
    // Er wurde gelesen — nur eben vergeblich; und aus einem Abzug, der nicht aktuell ist, kommt kein Alarm.
    expect(dienste.fehlendeQuellen).toEqual([]);
    const state = NetzStateReport.parse((await h.get()).json());
    expect(state.hosts.find((x) => x.id === "hivemind")?.alarms).toEqual([]);
  });

  it("ohne Peers bleibt der Host mit eigenem Hub bei „noch kein Abzug“, und der Bericht nennt `peers`", async () => {
    const { netz, sammler } = await lager([quelle("omarchy", [{ text: ABZUG }])], soll);
    await sammler.tick("omarchy");
    const h = await hub({ netz });
    const dienste = NetzDiensteReport.parse((await h.dienste()).json());
    expect(dienste.fehlendeQuellen).toEqual(["peers"]);
    expect(dienste.hosts.find((x) => x.id === "hivemind")).toMatchObject({ fehler: "noch kein Abzug" });
  });
});
