import { describe, expect, it } from "vitest";
import { LUFT, miniSpace, type MiniBreiten, type MiniMeasure } from "../../src/app/mini-space.ts";

/** Breiten am Element gemessen: Öffner mit Titel 344 (kleinstes Titelstück 200), drei Tasten 153, Paar 106, Play allein 53. */
const breiten: MiniBreiten = { natural: 344, titel: 200, tasten: 154, paar: 107, start: 54 };

/** Kachelleiste, gemessen ohne Mini: 1400 breit, Layout-Buttons bis 434, Kachel-Aktionen ab 684 in derselben Reihe, Tastatur-Zeile 270. */
const eineReihe: MiniMeasure = { freiAb: 440, freiBis: 678, teiltReihe: true };
const zweiReihen: MiniMeasure = { freiAb: 440, freiBis: 760, teiltReihe: false };

describe("Platzteilung der Kachelleiste mit Mini-Player (BUG-0356)", () => {
  it("reicht der Platz zwischen Buttons und Aktionen, bleibt die Tastatur-Zeile ganz", () => {
    expect(miniSpace({ ...eineReihe, freiBis: 1094 }, breiten, 270)).toEqual({ mini: 344, stufe: "titel", hint: null });
  });

  it("sonst gibt die Tastatur-Zeile so viel nach, wie dem Mini fehlt — die Reihe bleibt", () => {
    // frei: 678 − 440 = 238 → dem Mini fehlen 106 → Tastatur-Zeile 270 − 106 − 2 Luft.
    expect(miniSpace(eineReihe, breiten, 270)).toEqual({ mini: 344, stufe: "titel", hint: 162 });
  });

  it("ist sie aufgebraucht, nimmt der Mini nur, was frei ist: keinen Titel erzwingen, keine Reihe", () => {
    const eng: MiniMeasure = { ...eineReihe, freiBis: 465 };
    expect(miniSpace(eng, breiten, 270)).toEqual({ mini: 293, stufe: "titel", hint: 0 });
  });

  it("stehen die Kachel-Aktionen in der nächsten Reihe, füllt der Mini die erste — die Tastatur-Zeile bleibt", () => {
    expect(miniSpace(zweiReihen, breiten, 270)).toEqual({ mini: 320 - LUFT, stufe: "titel", hint: null });
  });
});

describe("Mini-Player lässt Stufe um Stufe nach, ehe er verschwindet (BUG-0354)", () => {
  /** Kopfzeile ohne Tastatur-Zeile: frei ist, was zwischen freiAb und freiBis bleibt. */
  const kopf = (frei: number): MiniMeasure => ({ freiAb: 0, freiBis: frei, teiltReihe: false });

  it("reicht der Platz nicht für den kleinsten Titel, stehen nur die drei Tasten", () => {
    expect(miniSpace(kopf(breiten.titel + LUFT - 1), breiten, 0)).toEqual({ mini: breiten.tasten, stufe: "tasten", hint: null });
  });

  it("dann Play/Pause mit Lautstärke-Menü, dann nur Play/Pause", () => {
    expect(miniSpace(kopf(breiten.tasten + LUFT - 1), breiten, 0)).toEqual({ mini: breiten.paar, stufe: "paar", hint: null });
    expect(miniSpace(kopf(breiten.paar + LUFT - 1), breiten, 0)).toEqual({ mini: breiten.start, stufe: "start", hint: null });
  });

  it("für Play/Pause allein reicht es nicht: kein Mini", () => {
    expect(miniSpace(kopf(breiten.start + LUFT), breiten, 0)?.stufe).toBe("start");
    expect(miniSpace(kopf(breiten.start + LUFT - 1), breiten, 0)).toBeNull();
  });

  it("die breiteste Stufe füllt, was frei ist — der Titel bekommt die Ellipse", () => {
    expect(miniSpace(kopf(260 + LUFT), breiten, 0)).toEqual({ mini: 260, stufe: "titel", hint: null });
  });
});
