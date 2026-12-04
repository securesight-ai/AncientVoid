import { describe, expect, it } from "vitest";
import { LUFT, MINI_MIN, miniSpace, type TileBarMeasure } from "../../../src/features/workspace/tile-bar-space.ts";

/** Kachelleiste, gemessen ohne Mini: Layout-Buttons bis 434, Kachel-Aktionen 716 breit, Tastatur-Zeile 270. */
const eineReihe: TileBarMeasure = { barWidth: 1400, gap: 6, buttonsRight: 434, actionsLeft: 684, actionsTop: 8, buttonsBottom: 52 };
const zweiReihen: TileBarMeasure = { ...eineReihe, barWidth: 760, actionsLeft: 44, actionsTop: 58 };

describe("Platzteilung der Kachelleiste mit Mini-Player (BUG-0356)", () => {
  it("reicht der Platz zwischen Buttons und Aktionen, bleibt die Tastatur-Zeile ganz", () => {
    expect(miniSpace({ ...eineReihe, actionsLeft: 1100 }, 344, 270)).toEqual({ mini: 344, hint: null });
  });

  it("sonst gibt die Tastatur-Zeile so viel nach, wie dem Mini fehlt — die Reihe bleibt", () => {
    // frei: 684 − 434 − 12 = 238 → dem Mini fehlen 106 → Tastatur-Zeile 270 − 106 − 2 Luft.
    expect(miniSpace(eineReihe, 344, 270)).toEqual({ mini: 344, hint: 162 });
  });

  it("ist sie aufgebraucht, nimmt der Mini nur, was frei ist: keinen Titel erzwingen, keine Reihe", () => {
    const eng: TileBarMeasure = { ...eineReihe, barWidth: 1187, actionsLeft: 471 };
    expect(miniSpace(eng, 344, 270)).toEqual({ mini: 293, hint: 0 });
  });

  it("stehen die Kachel-Aktionen in der nächsten Reihe, füllt der Mini die erste — die Tastatur-Zeile bleibt", () => {
    expect(miniSpace(zweiReihen, 344, 270)).toEqual({ mini: 320 - LUFT, hint: null });
  });

  it("für die Tasten allein reicht es nicht: kein Mini", () => {
    const knapp: TileBarMeasure = { ...zweiReihen, barWidth: 434 + 6 + MINI_MIN + LUFT };
    expect(miniSpace(knapp, 344, 270)).toEqual({ mini: MINI_MIN, hint: null });
    expect(miniSpace({ ...knapp, barWidth: knapp.barWidth - 1 }, 344, 270)).toBeNull();
  });
});
