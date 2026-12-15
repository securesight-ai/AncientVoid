import { describe, it, expect } from "vitest";
import { SNIPPET_MARK_OPEN } from "@ancientvoid/contracts";
import { idx, addSessionRow, seed, installFixture } from "./transcript-search.support.ts";
import { buildFtsQuery, editDistance, eventText, isSubsequence, rankCandidates, scanSnippet } from "../../../src/features/search/index.ts";

installFixture();

describe("query-Bau und Snippet des Durchlaufs", () => {
  it("indexiert eine Frage einmal, auch wenn die Kurzzeile sie wiederholt", () => {
    const ev = { type: "user", summary: "Kurbelwellenträger bestellen" };
    expect(eventText(ev as never, { kind: "session.prompt", text: "Kurbelwellenträger bestellen" })).toBe("Kurbelwellenträger bestellen");
    // Eine Kurzzeile mit eigenem Wortlaut bleibt stehen — sie trägt Begriffe,
    // die im Text fehlen (hier: „gesucht in Alternate“).
    const note = eventText({ type: "assistant", summary: "gesucht in Alternate" } as never, { text: "Im Sortiment" });
    expect(note).toContain("gesucht in Alternate");
    expect(note).toContain("Im Sortiment");
  });

  it("macht aus Begriffen Präfix-Phrasen und lässt Phrasen ganz", () => {
    expect(buildFtsQuery("Flowkey Jahres")).toEqual({ match: '"Flowkey"* "Jahres"*', terms: ["Flowkey", "Jahres"] });
    expect(buildFtsQuery('"exakte Phrase"')).toEqual({ match: '"exakte Phrase"', terms: ["exakte Phrase"] });
    expect(buildFtsQuery("—")).toBeNull();
    // FTS5-Syntax aus einer Eingabe darf nicht als Syntax wirken.
    expect(buildFtsQuery("or (und) NOT")?.match).toBe('"or"* "und"* "NOT"*');
    // Trenner sind keine Wortbestandteile: der Index zerlegt `tokdeck.env.key`
    // in vier Tokens, also muss auch die Suche als Phrase dieser Tokens laufen.
    expect(buildFtsQuery("tokdeck.env.key")).toEqual({ match: '"tokdeck env key"*', terms: ["tokdeck.env.key"] });
    expect(buildFtsQuery("EPIC-P75")?.match).toBe('"EPIC P75"*');
    // Pfade bleiben suchbar, auch mitten im Begriff.
    expect(buildFtsQuery("repos/tokdeck/README.md")?.match).toBe('"repos tokdeck README md"*');
  });

  it("findet einen Begriff mit Punkten und Schrägstrichen (Toolnamen, Pfade)", async () => {
    addSessionRow("spath", "/home/kaib/repos/tokdeck", "Token-Widget");
    await seed("spath", [
      { seq: 1, type: "user", payload: { kind: "session.prompt", text: "Wo liegt der Schlüssel für tokdeck?" } },
      { seq: 2, type: "assistant", payload: { kind: "message", text: "Der Schlüssel liegt in tokdeck.env.key im Repo." } },
    ]);
    const index = idx();
    await index.refresh();
    const res = await index.search({ q: "tokdeck.env.key" });
    expect(res.mode).toBe("and");
    expect(res.total).toBe(1);
    expect(res.hits[0]?.seq).toBe(2);
    // Auch der Pfad eines Dokuments ist ein Suchbegriff.
    const path = await index.search({ q: "repos/tokdeck/README.md" });
    expect(path.total).toBe(0);
    const other = await index.search({ q: "env.key" });
    expect(other.total).toBe(1);
  });

  it("sagt auch ohne Treffer, in welcher Rolle es läge", async () => {
    addSessionRow("srolle", "/home/kaib/repos/tokdeck", "Rollen");
    await seed("srolle", [
      { seq: 1, type: "user", payload: { kind: "session.prompt", text: "Wie heißt das Widget?" } },
      { seq: 2, type: "tool_result", payload: { name: "bash", input: { command: "cat tokdeck.env.key" }, text: "ergab vier Zeilen" } },
    ]);
    const index = idx();
    await index.refresh();
    // Standardrollen sind Frage und Antwort: hier liegt nichts — aber die Facetten
    // sagen, wo es liegt, sonst liest sich die leere Liste wie „nichts im Hub“.
    const empty = await index.search({ q: "tokdeck.env.key" });
    expect(empty.total).toBe(0);
    expect(empty.facets).toEqual([{ role: "tool", count: 1 }]);
    // Mit der Rolle an: derselbe Fund.
    const found = await index.search({ q: "tokdeck.env.key", roles: ["tool"] });
    expect(found.total).toBe(1);
  });

  it("markiert jeden Fund im Fensterausschnitt", () => {
    const snip = scanSnippet("nichts hier, aber Kurbel und wieder Kurbel am Ende", ["Kurbel"]);
    expect(snip.split(SNIPPET_MARK_OPEN).length - 1).toBe(2);
    expect(scanSnippet("ganz ohne Fund", ["fehit"]).includes(SNIPPET_MARK_OPEN)).toBe(false);
  });


  it("hält eine Tippfehler-Familie für ein Wort — das enthaltende gewinnt", async () => {
    addSessionRow("sfamilie", "/home/kaib/repos/tokdeck", "Token-Widget");
    await seed("sfamilie", [
      { seq: 1, type: "user", payload: { kind: "session.prompt", text: "warum finde ich tokdek nicht?" } },
      { seq: 2, type: "assistant", payload: { kind: "message", text: "tokde tokdec tokdeck — drei Varianten, ein Tool." } },
      { seq: 3, type: "user", payload: { kind: "session.prompt", text: "tokde und tokdec ebenfalls gestartet" } },
      { seq: 4, type: "assistant", payload: { kind: "message", text: "tokdeck und tokdeck laufen beide" } },
    ]);
    const index = idx();
    await index.refresh();
    // Alle drei Kandidaten treffen gleich oft. Vorschläge, die im größeren Wort
    // stecken, fallen weg — sonst steht Rauschen vor dem gesuchten Namen.
    const res = await index.search({ q: "tokdek" });
    const terms = (res.suggest ?? []).map((s) => s.term);
    expect(terms).toContain("tokdeck");
    expect(terms).not.toContain("tokde");
    expect(terms).not.toContain("tokdec");
  });

  it("schlägt das echte Wort vor, wenn der getippte nur die eigene Frage trifft", async () => {
    addSessionRow("srate", "/home/kaib/repos/tokdeck", "Token-Widget");
    await seed("srate", [
      // Der Vertipper steckt im Bestand — in genau der Frage, die ihn enthält.
      { seq: 1, type: "user", payload: { kind: "session.prompt", text: "warum finde ich tokdek nicht?" } },
      { seq: 2, type: "assistant", payload: { kind: "message", text: "tokdeck läuft auf 127.0.0.1:7474." } },
      { seq: 3, type: "user", payload: { kind: "session.prompt", text: "starte tokdeck neu" } },
      { seq: 4, type: "assistant", payload: { kind: "message", text: "tokdeck ist wieder da, Token laufen." } },
    ]);
    const index = idx();
    await index.refresh();
    // Der rohe Begriff hat recht und ist trotzdem nutzlos: eine Fundstelle, die
    // sich selbst wiederholt. Das echte Wort bringt vier — also der Vorschlag.
    const res = await index.search({ q: "tokdek" });
    expect(res.mode).toBe("and");
    expect(res.total).toBe(1);
    expect(res.suggest).toEqual([{ term: "tokdeck", count: 3 }]);
    // Der Vorschlag wird nicht heimlich benutzt: die Liste bleibt, was bestellt
    // wurde; der Chip entscheidet.
    const echt = await index.search({ q: "tokdeck" });
    expect(echt.mode).toBe("and");
    expect(echt.total).toBe(3);
    expect(echt.suggest).toBeUndefined();
  });

  it("rätselt nicht, sondern berichtigt gegen die Wörter des Index", () => {
    expect(editDistance("tokdek", "tokdeck", 1)).toBe(1);
    expect(editDistance("tokdek", "token", 1)).toBeGreaterThan(1);
    expect(isSubsequence("tokdek", "tokdeck")).toBe(true);
    expect(isSubsequence("tokdek", "decktok")).toBe(false);
    // Ein Zeichen Unterschied, gleiche Länge: Kandidat. Völlig anderes Wort: nicht.
    expect(rankCandidates("tokdek", ["tokdeck", "token", "tokenses"])).toEqual(["tokdeck"]);
    // Kurze Begriffe werden nicht geraten — „und“ findet sonst „undd“.
    expect(rankCandidates("undd", ["und", "uns", "under"])).toEqual([]);
    // Ab acht Zeichen sind zwei Tippfehler erlaubt.
    expect(rankCandidates("sessiontextt", ["sessiontext", "session"])).toEqual(["sessiontext"]);
  });

  it("findet einen vertippten Begriff und sagt, welches Wort gemeint war", async () => {
    addSessionRow("stypo", "/home/kaib/repos/tokdeck", "Token-Widget");
    await seed("stypo", [
      { seq: 1, type: "user", payload: { kind: "session.prompt", text: "Wie heißt das Widget für Token-Tempo?" } },
      { seq: 2, type: "assistant", payload: { kind: "message", text: "Es heißt tokdeck und läuft auf 127.0.0.1:7474." } },
    ]);
    const index = idx();
    await index.refresh();
    // „tokdek“ ist Präfix von nichts und Teilwort von nichts: ohne die vierte
    // Stufe wäre das ein stiller Null-Treffer, obwohl jede Zeile „tokdeck“ kennt.
    const res = await index.search({ q: "tokdek" });
    expect(res.mode).toBe("typo");
    expect(res.total).toBe(1);
    expect(res.hits[0]?.seq).toBe(2);
    expect(res.corrected).toContain("tokdeck");
    // Ein Wort, das im Index nirgends vorkommt, bleibt leer — die vierte Stufe
    // erfindet keine Funde.
    const none = await index.search({ q: "zwerchfellpumpe" });
    expect(none.total).toBe(0);
    expect(none.mode).toBe("and");
    expect(none.corrected).toBeUndefined();
  });

});
