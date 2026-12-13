import { describe, expect, it } from "vitest";
import {
  VERLAUF_MAX,
  pfeilErlaubt,
  promptTextAusEreignis,
  verlaufAnhängen,
  verlaufBlättern,
  verlaufKurz,
  verlaufLesen,
  verlaufAusEreignissen,
  verlaufSchreiben,
  verlaufSchlüssel,
} from "../../../src/features/composer/domain/prompt-history.ts";

// Feature „Prompt-Verlauf“ (ADR-0104): ↑ auf der Tastatur, Knopf am Handy. Die Regel,
// was wie oft wo steht, liegt komplett in diesem reinen Modul — hier steht sie im Test.

describe("verlaufAnhängen", () => {
  it("stellt den neuesten nach oben", () => {
    expect(verlaufAnhängen(["zwei", "eins"], "drei")).toEqual(["drei", "zwei", "eins"]);
  });

  it("wandert eine wiederholte Eingabe nach oben statt sie zu verdoppeln", () => {
    expect(verlaufAnhängen(["b", "a", "c"], "a")).toEqual(["a", "b", "c"]);
  });

  it("leere und Whitespace-Eingaben kommen nicht in den Ring", () => {
    expect(verlaufAnhängen(["a"], "   ")).toEqual(["a"]);
    expect(verlaufAnhängen([], "")).toEqual([]);
  });

  it("begrenzt den Ring und schneidet das älteste ab", () => {
    const Start = Array.from({ length: VERLAUF_MAX }, (_, i) => `p${i}`);
    const next = verlaufAnhängen(Start, "neu");
    expect(next).toHaveLength(VERLAUF_MAX);
    expect(next[0]).toBe("neu");
    expect(next).not.toContain(`p${VERLAUF_MAX - 1}`);
  });

  it("spart den Rand nicht aus, wenn der Ring noch leer ist", () => {
    expect(verlaufAnhängen([], "  Hallo  ")).toEqual(["Hallo"]);
  });
});

describe("verlaufLesen / verlaufSchreiben", () => {
  it("roundtrip bleibt erhalten", () => {
    expect(verlaufLesen(verlaufSchreiben(["a", "b"]))).toEqual(["a", "b"]);
  });

  it("kaputter Speicherinhalt ist leer, kein Crash", () => {
    expect(verlaufLesen("{kein json")).toEqual([]);
    expect(verlaufLesen(null)).toEqual([]);
    expect(verlaufLesen(undefined)).toEqual([]);
    expect(verlaufLesen('{"nicht":"ein array"}')).toEqual([]);
  });

  it("fremde Elemente und leere Sätze werden aussortiert", () => {
    expect(verlaufLesen('["a", 7, null, "  ", "b"]')).toEqual(["a", "b"]);
  });

  it("der Schlüssel sitzt je Sitzung", () => {
    expect(verlaufSchlüssel("s1")).not.toBe(verlaufSchlüssel("s2"));
    expect(verlaufSchlüssel("s1")).toContain("s1");
  });
});

describe("pfeilErlaubt", () => {
  it("im leeren Feld holt ↑ den letzten Prompt", () => {
    expect(pfeilErlaubt("zurück", "", 0, -1)).toBe(true);
    expect(pfeilErlaubt("zurück", "   ", 3, -1)).toBe(true);
  });

  it("mitten im eigenen Text verschiebt ↑ nur den Cursor", () => {
    expect(pfeilErlaubt("zurück", "langer Text", 5, -1)).toBe(false);
  });

  it("am Anfang des eigenen Textes darf ↑ blättern", () => {
    expect(pfeilErlaubt("zurück", "langer Text", 0, -1)).toBe(true);
  });

  it("↓ blättert nur, wenn man gerade blättert", () => {
    expect(pfeilErlaubt("vor", "was auch immer", 15, -1)).toBe(false);
    expect(pfeilErlaubt("vor", "blättern", 4, 2)).toBe(true);
  });

  it("während des Blätterns sind beide Pfeile frei", () => {
    expect(pfeilErlaubt("zurück", "ein Prompt", 7, 0)).toBe(true);
  });
});

describe("verlaufBlättern", () => {
  const liste = ["neuester", "mittlerer", "ältester"];

  it("holt aus dem Entwurf zuerst den neuesten und rettet den Entwurf", () => {
    const r = verlaufBlättern(liste, -1, "zurück", "mein halbfertiger Text");
    expect(r).toEqual({ index: 0, text: "neuester", entwurf: "mein halbfertiger Text" });
  });

  it("blättert weiter bis zur ältesten Eingabe und bleibt dann stehen", () => {
    const eins = verlaufBlättern(liste, -1, "zurück", "");
    const zwei = verlaufBlättern(liste, eins.index, "zurück", eins.entwurf);
    const drei = verlaufBlättern(liste, zwei.index, "zurück", zwei.entwurf);
    const vier = verlaufBlättern(liste, drei.index, "zurück", drei.entwurf);
    expect([eins.text, zwei.text, drei.text]).toEqual(["neuester", "mittlerer", "ältester"]);
    expect(vier).toEqual({ index: 2, text: "ältester", entwurf: "" });
  });

  it("zurück zum Entwurf: ↓ von der neuesten Eingabe gibt den geretteten Text wieder", () => {
    const hoch = verlaufBlättern(liste, -1, "zurück", "Entwurf");
    const runter = verlaufBlättern(liste, hoch.index, "vor", hoch.entwurf);
    expect(runter).toEqual({ index: -1, text: "Entwurf", entwurf: "" });
  });

  it("↑ am unteren Rand erfindet nichts", () => {
    const r = verlaufBlättern(liste, -1, "vor", "nur Entwurf");
    expect(r).toEqual({ index: -1, text: "nur Entwurf", entwurf: "nur Entwurf" });
  });

  it("ohne Verlauf bleibt das Feld, was es war", () => {
    expect(verlaufBlättern([], -1, "zurück", "x")).toEqual({ index: -1, text: "x", entwurf: "x" });
  });
});

describe("Prompt aus dem Protokold", () => {
  // Die Form ist nachgemessen (GET /api/sessions/:id/events am Live-Hub, 26.11.2026):
  // {seq, ts, sessionId, type, summary, payload:{kind, actor, text}, blobRef}.
  const ereignis = (seq: number, text: string) => ({
    seq,
    ts: "2026-11-26T07:00:00.000Z",
    sessionId: "s1",
    type: "user",
    summary: text.slice(0, 30),
    payload: { kind: "session.prompt", actor: "pi", text },
    blobRef: null,
  });

  it("liest den Text aus einem echten Prompt-Ereignis", () => {
    expect(promptTextAusEreignis(ereignis(7, "bau die Karten um"))).toBe("bau die Karten um");
  });

  it("lässt fremde Payloads in Ruhe, statt zu werfen", () => {
    expect(promptTextAusEreignis({ type: "user", payload: null })).toBeNull();
    expect(promptTextAusEreignis({ type: "user", payload: "text" })).toBeNull();
    expect(promptTextAusEreignis({ type: "user", payload: { kind: "session.resumed" } })).toBeNull();
    expect(promptTextAusEreignis({ type: "assistant", payload: { kind: "session.prompt", text: "x" } })).toBeNull();
    expect(promptTextAusEreignis({ type: "user" })).toBeNull();
  });

  it("ziehen den Ring aus einer gemischten Protokollseite", () => {
    const seite = [
      ereignis(1, "erster Auftrag"),
      { seq: 2, type: "assistant", payload: { kind: "message", text: "antwort" } },
      { seq: 3, type: "system", payload: { kind: "session.no_worktree_isolation" } },
      ereignis(4, "zweiter Auftrag"),
      ereignis(5, "erster Auftrag"), // Zwilling
    ];
    expect(verlaufAusEreignissen(seite)).toEqual(["erster Auftrag", "zweiter Auftrag"]);
  });

  it("bleibt leer, wenn die Seite keine Prompte trägt — und wirft nicht", () => {
    const seite = [
      { seq: 1, type: "system", payload: { kind: "session.started" } },
      { seq: 2, type: "user", payload: { kind: "session.handover_out", text: "kein Auftrag" } },
    ];
    expect(verlaufAusEreignissen(seite)).toEqual([]);
  });
});

describe("verlaufKurz", () => {
  it("macht Zeilen flach", () => {
    expect(verlaufKurz("zeile eins\nzeile zwei\tTab")).toBe("zeile eins zeile zwei Tab");
  });

  it("kürzt lang und nennt das beim Zeichen", () => {
    const kurz = verlaufKurz("x".repeat(400), 40);
    expect(kurz).toHaveLength(40);
    expect(kurz.endsWith("…")).toBe(true);
  });
});
