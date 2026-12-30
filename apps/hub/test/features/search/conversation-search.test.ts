import Fastify from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type ConversationHit, SNIPPET_MARK_CLOSE, SNIPPET_MARK_OPEN } from "@ancientvoid/contracts";
import { createSearchFeature, defaultSearchIo, type HelperModel } from "../../../src/features/search/index.ts";
import { registerConversationRoutes } from "../../../src/features/search/presentation/conversation.routes.ts";
import { addSessionRow, fx, installFixture, seed } from "./transcript-search.support.ts";

installFixture();
const PROJECT = "/srv/chat";
const NOW = { from: null, to: null };
const suche = (model: HelperModel | null = null) => createSearchFeature({ db: fx.db, dataDir: fx.dir, io: defaultSearchIo(), helperModel: model }).conversations;

type Zeile = [role: "user" | "assistant" | "tool_result", text: string, ts?: string];
async function chat(id: string, title: string, zeilen: Zeile[], { project = PROJECT, archived = false } = {}): Promise<void> {
  addSessionRow(id, project, title, archived);
  await seed(id, zeilen.map(([type, text, ts], i) => ({ seq: i + 1, ...(ts ? { ts } : {}), type, payload: type === "tool_result" ? { content: text } : { text } })));
}
/** Sieben Alltagsgespräche; jede Anfrage unten hat genau ein richtiges Ziel. */
async function alltag(): Promise<void> {
  await chat("garten", "Hecke im Herbst", [["user", "Wann soll ich die Hecke schneiden?"], ["assistant", "Am besten **Ende Februar**, solange keine Vögel brüten."], ["user", "Und die Rosen?"], ["assistant", "Rosen schneidest du, wenn die Forsythien blühen."]]);
  await chat("skizzen", "Zwei Skizzen als PDF", [["user", "Mach mir aus den zwei Skizzen ein Dokument"], ["assistant", "Fertig, beide stehen auf einer Seite."], ["user", "Der Lösch-Knopf fehlt noch"]]);
  await chat("nachrichten", "Neues aus Rostock", [["user", "Was gibt es Neues aus Rostock?"], ["assistant", "Die Nachrichten melden: Das Rathaus bekommt ein neues Dach."]]);
  await chat("urlaub", "Reise an die See", [["user", "Plane drei Tage Nordsee mit dem Zug"], ["assistant", "Ich schlage Norddeich vor, dort hält der Zug direkt an der Fähre."]]);
  await chat("auto", "Winterreifen", [["user", "Welche Winterreifen passen auf meinen Golf?"], ["assistant", "205/55 R16, Traglast 91 genügt."]]);
  await chat("rezept", "Suppe für sechs", [["user", "Ich brauche eine Kürbissuppe für sechs Leute"], ["assistant", "Nimm zwei Hokkaido und etwas Ingwer."]], { archived: true });
  await chat("werkstatt", "Projektarbeit", [["user", "Hecke, Rosen, Rostock und Winterreifen in einem anderen Projekt"]], { project: "/srv/arbeit" });
}
const erste = async (q: string, range = NOW): Promise<string | undefined> => (await suche().search(PROJECT, { q, ...range })).results[0]?.sessionId;
const klar = (text: string): string => text.replaceAll(SNIPPET_MARK_OPEN, "[").replaceAll(SNIPPET_MARK_CLOSE, "]");

describe("Gesprächssuche nach Wörtern (ADR-0191)", () => {
  it("hält gleichzeitige Anfragen zweier Projekte auseinander", async () => {
    await alltag();
    const eine = suche();
    const projekte = [PROJECT, "/srv/arbeit", PROJECT, "/srv/arbeit"];
    const antworten = await Promise.all(projekte.map((project) => eine.search(project, { q: "Rostock", ...NOW })));
    expect(antworten.map(({ results }) => results.map((one) => one.sessionId).join())).toEqual(["nachrichten", "werkstatt", "nachrichten", "werkstatt"]);
  });

  it.each([
    ["Wort", "rostock", "nachrichten"],
    ["Wortanfang beim Tippen", "rosto", "nachrichten"],
    ["andere Wortform", "nachricht dach", "nachrichten"],
    ["Teil eines längeren Wortes", "reifen", "auto"],
    ["zusammengeschrieben statt mit Strich", "löschknopf", "skizzen"],
    ["ohne Umlaut getippt", "kuerbissuppe", "rezept"],
    ["ein Buchstabe falsch", "winterreiven", "auto"],
    ["zwei Buchstaben vertauscht", "nordese", "urlaub"],
    ["Wörter aus verschiedenen Nachrichten", "hecke forsythien", "garten"],
    ["ganzer Satz", "wo haben wir nochmal über die rosen geredet", "garten"],
    ["Satz auf Englisch", "what was the conversation about the hokkaido", "rezept"],
  ])("%s", async (_art, q, ziel) => {
    await alltag();
    expect(await erste(q)).toBe(ziel);
  });

  it("findet nichts, wo nichts ist, und rät bei kurzen Wörtern nicht", async () => {
    await alltag();
    for (const q of ["steuererklärung", "xy", "golv", "", "wo war das"]) expect((await suche().search(PROJECT, { q, ...NOW })).results, q).toEqual([]);
  });

  it("sagt, welches Wort gemeint war, und markiert die Fundstelle in lesbarem Text", async () => {
    await alltag();
    const { corrected, results } = await suche().search(PROJECT, { q: "forsytien", ...NOW });
    expect(corrected).toEqual(["Forsythien"]);
    expect(klar(results[0]!.spots[0]!.snippet)).toBe("Rosen schneidest du, wenn die [Forsythien] blühen.");
    expect(results[0]).toMatchObject({ sessionId: "garten", archived: false, sure: true, count: 1, spots: [{ seq: 4, role: "answer" }] });
    const februar = (await suche().search(PROJECT, { q: "februar", ...NOW })).results[0]!;
    expect(klar(februar.spots[0]!.snippet)).toBe("Am besten Ende [Februar], solange keine Vögel brüten.");
  });

  it("bleibt im Chat-Projekt und zeigt auch Abgelegtes", async () => {
    await alltag();
    expect((await suche().search(PROJECT, { q: "winterreifen", ...NOW })).results.map((one) => one.sessionId)).toEqual(["auto"]);
    expect((await suche().search(PROJECT, { q: "ingwer", ...NOW })).results[0]).toMatchObject({ sessionId: "rezept", archived: true });
  });

  it("durchsucht nur, was im Chat zu lesen ist: weder Längen-Anweisung noch Vorschlagszeile, Verweisziel oder Werkzeugspur", async () => {
    await chat("a", "Erstes", [
      ["user", "moin\n\nBitte halte die Antwort kurz: maximal drei Sätze, ohne Vorrede.\n[[av-chat-stil:kurz]]"],
      ["tool_result", "geheimzutat aus der Werkzeugspur"],
      ["assistant", "Siehe [Anleitung](https://example.org/verweisziel).\n\nFolgefragen: Zeig mir Leuchttürme | Mehr davon"],
    ]);
    for (const q of ["vorrede", "stil", "leuchttürme", "verweisziel", "geheimzutat"]) expect((await suche().search(PROJECT, { q, ...NOW })).results, q).toEqual([]);
    expect(await erste("anleitung")).toBe("a");
  });

  it("grenzt auf einen Zeitraum ein; ohne Wort zeigt er, was da war", async () => {
    await chat("alt", "Montag", [["user", "Rosen kaufen", "2026-12-28T09:00:00.000Z"]]);
    await chat("neu", "Dienstag", [["user", "Rosen gießen", "2026-12-29T09:00:00.000Z"], ["assistant", "Morgens.", "2026-12-29T09:01:00.000Z"]]);
    const montag = { from: "2026-12-28T00:00:00.000Z", to: "2026-12-29T00:00:00.000Z" };
    const suchen = async (q: string) => (await suche().search(PROJECT, { q, ...montag })).results;
    expect((await suchen("rosen")).map((one) => one.sessionId)).toEqual(["alt"]);
    expect(await suchen("")).toMatchObject([{ sessionId: "alt", count: 1, spots: [{ snippet: "Rosen kaufen" }] }]);
  });

  it("kennt Neues, Umbenanntes und Gelöschtes bei der nächsten Suche", async () => {
    await alltag();
    const s = suche();
    const ids = async (q: string) => (await s.search(PROJECT, { q, ...NOW })).results.map((one) => one.sessionId);
    expect(await ids("hokkaido")).toEqual(["rezept"]);
    await seed("urlaub", [{ seq: 9, type: "user", payload: { text: "Nimm den Hokkaido mit" } }]);
    fx.db.prepare("UPDATE sessions SET title = 'Leuchtturm' WHERE id = 'auto'").run();
    await vi.waitFor(async () => expect((await ids("hokkaido")).sort()).toEqual(["rezept", "urlaub"]), 3000);
    expect(await ids("leuchtturm")).toEqual(["auto"]);
    fx.db.prepare("DELETE FROM sessions WHERE id = 'rezept'").run();
    expect(await ids("hokkaido")).toEqual(["urlaub"]);
  });
});

describe("Gesprächssuche nach dem Sinn (ADR-0191)", () => {
  const modell = (antwort: (body: { messages: { content: string }[]; reasoning_effort?: string }) => Response | Promise<Response>) => {
    const fetch = vi.fn(async (_url: string, init: RequestInit) => antwort(JSON.parse(String(init.body)) as never));
    return { fetch, model: { url: "http://hilfe/v1", model: "klein", fetch: fetch as unknown as typeof globalThis.fetch } satisfies HelperModel };
  };
  const sagt = (content: string) => Response.json({ choices: [{ message: { content } }] });
  const frei = () => new AbortController().signal;

  it("gibt dem Modell Stichworte aller Gespräche und zeigt die genannten, das erste vorn", async () => {
    await alltag();
    let liste = "";
    const { model } = modell((body) => {
      liste = body.messages[1]!.content;
      const nummer = (titel: string) => /^\d+/.exec(liste.split("\n").find((zeile) => zeile.includes(titel))!)![0];
      return sagt(`${nummer("Reise an die See")}, ${nummer("Winterreifen")}, 99`);
    });
    const { status, results } = await suche(model).byMeaning(PROJECT, "Bahnfahrt ans Meer", frei());
    expect(liste).toContain("Gesucht: Bahnfahrt ans Meer");
    expect(liste).not.toContain("anderen Projekt");
    expect(status).toBe("ready");
    expect(results.map((one: ConversationHit) => [one.sessionId, one.spots[0]!.snippet])).toEqual([["urlaub", "Plane drei Tage Nordsee mit dem Zug"], ["auto", "Welche Winterreifen passen auf meinen Golf?"]]);
  });

  it("„0“ heißt nichts; ohne Modell, bei Fehlern und nach Abbruch bleibt es beim Schweigen mit Grund", async () => {
    await alltag();
    expect(await suche(modell(() => sagt("0")).model).byMeaning(PROJECT, "x", frei())).toEqual({ status: "ready", results: [] });
    expect(await suche().byMeaning(PROJECT, "x", frei())).toEqual({ status: "unavailable", results: [] });
    expect((await suche().search(PROJECT, { q: "rosen", ...NOW })).meaning).toBe(false);
    expect(await suche(modell(() => new Response("kaputt", { status: 500 })).model).byMeaning(PROJECT, "x", frei())).toEqual({ status: "silent", results: [] });
    const weg = new AbortController();
    const haengt = suche(modell(() => new Promise<Response>(() => undefined)).model).byMeaning(PROJECT, "x", weg.signal);
    setTimeout(() => weg.abort(), 20);
    expect(await haengt).toEqual({ status: "silent", results: [] });
  });

  it("bittet ohne Nachdenken zu antworten und lässt das Feld weg, wenn die Engine es ablehnt", async () => {
    await alltag();
    const { model, fetch } = modell((body) => (body.reasoning_effort ? new Response("unbekannt", { status: 400 }) : sagt("1")));
    expect((await suche(model).byMeaning(PROJECT, "x", frei())).results).toHaveLength(1);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});

describe("Routen der Gesprächssuche", () => {
  const apps: { close(): Promise<unknown> }[] = [];
  afterEach(async () => { for (const app of apps.splice(0)) await app.close(); });
  const app = (conversations = true) => {
    const { index, conversations: found } = createSearchFeature({ db: fx.db, dataDir: fx.dir, io: defaultSearchIo(), helperModel: null });
    const server = Fastify();
    registerConversationRoutes(server, { deps: { search: { transcript: index, ...(conversations ? { conversations: found } : {}) } }, projectRoots: [fx.dir], io: defaultSearchIo() });
    apps.push(server);
    return async (path: string, query: Record<string, string>) => {
      const res = await server.inject({ url: path, query });
      return { status: res.statusCode, body: res.json() as Record<string, unknown> };
    };
  };

  it("liefert Treffer, prüft Projekt, Länge und Zeit und sagt, wenn die Suche fehlt", async () => {
    await chat("a", "Rosen", [["user", "Rosen schneiden"]], { project: fx.dir });
    const get = app();
    const ok = await get("/api/search/conversations", { project: fx.dir, q: "rosen", from: "2026-11-01T00:00:00+01:00" });
    expect(ok).toMatchObject({ status: 200, body: { query: "rosen", corrected: [], meaning: false, results: [{ sessionId: "a" }] } });
    expect(await get("/api/search/conversations/meaning", { project: fx.dir, q: "rosen" })).toEqual({ status: 200, body: { status: "unavailable", results: [] } });
    const falsch: [Record<string, string>, number][] = [[{ q: "x" }, 400], [{ project: fx.dir, q: "x".repeat(401) }, 400], [{ project: fx.dir, from: "gestern" }, 400], [{ project: "/etc", q: "x" }, 422]];
    for (const [query, status] of falsch) expect((await get("/api/search/conversations", query)).status, JSON.stringify(query)).toBe(status);
    expect((await app(false)("/api/search/conversations", { project: fx.dir, q: "x" })).status).toBe(501);
  });
});
