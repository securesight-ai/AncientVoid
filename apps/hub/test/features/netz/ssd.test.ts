/**
 * EPIC-P110 T110.21: Tests für den SSD-Lesemuster-Sammler.
 */
import { describe, expect, it } from "vitest";
import { parseFindAusgabe, schatzLesungenProWoche, berechneDegradation, SSD_SCHWELLEN } from "../../../src/features/netz/infrastructure/ssd.ts";

describe("parseFindAusgabe", () => {
  it("parst die Ausgabe von find", () => {
    const ausgabe = `
132000000000 1703000000 /home/kai/.cache/huggingface/models/deepseek-v4.1-flash.gguf
8500000000 1703100000 /var/lib/ollama/models/llama-3.2.gguf
    `.trim();
    const dateien = parseFindAusgabe(ausgabe);
    expect(dateien).toHaveLength(2);
    expect(dateien[0]).toMatchObject({
      groesseBytes: 132000000000,
      atime: 1703000000,
      pfad: "/home/kai/.cache/huggingface/models/deepseek-v4.1-flash.gguf",
    });
    expect(dateien[1]).toMatchObject({
      groesseBytes: 8500000000,
      atime: 1703100000,
      pfad: "/var/lib/ollama/models/llama-3.2.gguf",
    });
  });

  it("ignoriert leere Zeilen", () => {
    const ausgabe = `
132000000000 1703000000 /pfad/datei.gguf

    `.trim();
    const dateien = parseFindAusgabe(ausgabe);
    expect(dateien).toHaveLength(1);
  });

  it("ignoriert ungültige Zeilen", () => {
    const ausgabe = `
132000000000 1703000000 /pfad/datei.gguf
invalid line
    `.trim();
    const dateien = parseFindAusgabe(ausgabe);
    expect(dateien).toHaveLength(1);
  });

  it("parst Pfade mit Leerzeichen", () => {
    const ausgabe = `
132000000000 1703000000 /pfad/mit leerzeichen/datei.gguf
    `.trim();
    const dateien = parseFindAusgabe(ausgabe);
    expect(dateien).toHaveLength(1);
    expect(dateien[0]?.pfad).toBe("/pfad/mit leerzeichen/datei.gguf");
  });
});

describe("schatzLesungenProWoche", () => {
  const jetzt = Date.now();

  it("schätzt hohe Lesevorgänge für sehr junge Dateien", () => {
    const atime = jetzt - 0.5 * 24 * 60 * 60 * 1000; // 12 Stunden alt
    const lesungen = schatzLesungenProWoche(atime, jetzt);
    expect(lesungen).toBe(100);
  });

  it("schätzt mittlere Lesevorgänge für junge Dateien", () => {
    const atime = jetzt - 3 * 24 * 60 * 60 * 1000; // 3 Tage alt
    const lesungen = schatzLesungenProWoche(atime, jetzt);
    expect(lesungen).toBe(50);
  });

  it("schätzt niedrige Lesevorgänge für ältere Dateien", () => {
    const atime = jetzt - 15 * 24 * 60 * 60 * 1000; // 15 Tage alt
    const lesungen = schatzLesungenProWoche(atime, jetzt);
    expect(lesungen).toBe(10);
  });

  it("schätzt sehr niedrige Lesevorgänge für sehr alte Dateien", () => {
    const atime = jetzt - 60 * 24 * 60 * 60 * 1000; // 60 Tage alt
    const lesungen = schatzLesungenProWoche(atime, jetzt);
    expect(lesungen).toBe(1);
  });
});

describe("berechneDegradation", () => {
  it("berechnet Degradation korrekt", () => {
    const aktuell = 2.3;
    const vor30Tagen = 5.8;
    const degradation = berechneDegradation(aktuell, vor30Tagen);
    expect(degradation).toBeCloseTo(60.34, 1);
  });

  it("gibt null zurück, wenn keine historischen Daten verfügbar sind", () => {
    const degradation = berechneDegradation(2.3, null);
    expect(degradation).toBeNull();
  });

  it("gibt null zurück, wenn der historische Wert 0 ist", () => {
    const degradation = berechneDegradation(2.3, 0);
    expect(degradation).toBeNull();
  });

  it("gibt 0 zurück, wenn keine Degradation vorliegt", () => {
    const degradation = berechneDegradation(5.8, 5.8);
    expect(degradation).toBe(0);
  });

  it("gibt negative Werte zurück, wenn die Geschwindigkeit gestiegen ist", () => {
    const degradation = berechneDegradation(6.0, 5.8);
    expect(degradation).toBeCloseTo(-3.45, 1);
  });
});

describe("SSD_SCHWELLEN", () => {
  it("hat die richtigen Schwellenwerte", () => {
    expect(SSD_SCHWELLEN.minGroesseBytes).toBe(10 * 1024 * 1024 * 1024);
    expect(SSD_SCHWELLEN.minLesungenProWoche).toBe(50);
    expect(SSD_SCHWELLEN.degradationProzent).toBe(30);
    expect(SSD_SCHWELLEN.refreshTaktTage).toBe(30);
  });
});