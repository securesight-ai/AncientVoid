import { describe, expect, it } from "vitest";
import type { ChatQuellen } from "@ancientvoid/contracts";
import { createQuellvorrat } from "../../../src/features/chat/application/quellenvorrat.ts";
import { quellenFenster } from "../../../src/features/chat/domain/quellen-fenster.ts";

const LEER: ChatQuellen = { netz: [], unterlagen: [], vollstaendig: false, schritte: 0 };

/** Plan Punkt 3: die Quellen-Abfrage läuft erst beim Aufklappen und nur einmal je Antwort. */
describe("Quellenvorrat der Chat-Fläche", () => {
  it("ohne Aufklappen läuft keine Anfrage", () => {
    let angefragt = 0;
    const vorrat = createQuellvorrat(async () => { angefragt += 1; return LEER; });
    expect(vorrat.stand()).toEqual({ quelle: null, laedt: false, fehler: null });
    expect(vorrat.anfragen()).toBe(0);
    expect(angefragt).toBe(0);
  });

  it("beim ersten Aufklappen kommt eine Anfrage, danach steht die Liste", async () => {
    const vorrat = createQuellvorrat(async () => ({ ...LEER, schritte: 7 }));
    await vorrat.lade("s1", 10, 24);
    expect(vorrat.anfragen()).toBe(1);
    expect(vorrat.stand().quelle?.schritte).toBe(7);
    expect(vorrat.stand().laedt).toBe(false);
  });

  it("dasselbe Aufklappen noch einmal fragt nicht erneut, andere Antwort schon", async () => {
    const vorrat = createQuellvorrat(async () => LEER);
    await vorrat.lade("s1", 10, 24);
    await vorrat.lade("s1", 10, 24);
    expect(vorrat.anfragen()).toBe(1);
    await vorrat.lade("s1", 25, 40);
    expect(vorrat.anfragen()).toBe(2);
  });

  it("eine fehlgeschlagene Abfrage bleibt als Grund sichtbar und wird nicht als leer gemerkt", async () => {
    const vorrat = createQuellvorrat(async () => { throw new Error("Hub antwortet nicht"); });
    await vorrat.lade("s1", 1, 2);
    expect(vorrat.stand()).toEqual({ quelle: null, laedt: false, fehler: "Hub antwortet nicht" });
    await vorrat.lade("s1", 1, 2);
    expect(vorrat.anfragen()).toBe(2);
  });
});

/** Das Fenster muss die letzte Frage bis zur letzten Antwort fassen — nicht den ganzen Chat. */
describe("Fenster der letzten Antwort", () => {
  it("FRAGE 4, Antwort 9, dann FRAGE 12, Antwort 17: gesucht wird 12 bis 17", () => {
    const fenster = quellenFenster([
      { kind: "question", seq: 4 },
      { kind: "answer", seq: 9 },
      { kind: "question", seq: 12 },
      { kind: "answer", seq: 17 },
    ]);
    expect(fenster).toEqual({ von: 12, bis: 17 });
  });

  it("ohne Antwort wird nichts gesucht als bis-null", () => {
    expect(quellenFenster([{ kind: "question", seq: 3 }])).toEqual({ von: 3, bis: 0 });
  });
});
