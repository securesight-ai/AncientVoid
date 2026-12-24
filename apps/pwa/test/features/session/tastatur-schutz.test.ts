import { describe, expect, it, beforeEach } from "vitest";

import {
  feldFokusVergessen,
  merkeFeldFokus,
  tastaturLaeuft,
} from "../../../src/shared/session/tastatur-schutz.ts";

// BUG-0445: beim Hochfahren der Bildschirmtastatur schrumpft der Layout-Viewport
// unter SHORT_VIEWPORT_PX (520). Die Steuerung darf in diesem Moment nicht weggeklappt
// werden — sonst verschwindet das Chatfeld unter dem Finger, Chrome entzieht den Fokus
// und die Tastatur faellt sofort wieder zu.
describe("Tastatur-Schutz", () => {
  beforeEach(() => feldFokusVergessen());

  it("laeuft nicht ohne Tipp", () => {
    expect(tastaturLaeuft()).toBe(false);
  });

  it("deckt die Luecke zwischen Tipp und Umbau ab (4 ms im Geraete-Log)", () => {
    merkeFeldFokus(1000);
    expect(tastaturLaeuft(1004)).toBe(true);
  });

  it("laedt nach der Schutzzeit wieder durch", () => {
    merkeFeldFokus(1000);
    expect(tastaturLaeuft(1000 + 2999)).toBe(true);
    expect(tastaturLaeuft(1000 + 3001)).toBe(false);
  });

  // Die Element-Erkennung (istEingabefeld) wird hier nicht geprueft: Das Repo hat
  // keine DOM-Testumgebung (kein jsdom), und die Erkennung laeuft im Geraete-Log
  // nach: `FOCUS IN TEXTAREA.composer-input` ist der Fall, der den Schutz startet.
});