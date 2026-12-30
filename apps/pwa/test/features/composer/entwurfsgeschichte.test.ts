import { describe, expect, it } from "vitest";
import {
  EINFÜGE_SPRUNG,
  PAUSE_MS,
  STAPEL_MAX,
  geschichteNeu,
  notiz,
  rückTaste,
  schrittVor,
  schrittZurück,
} from "../../../src/features/composer/domain/entwurfsgeschichte.ts";

const tippen = (g: ReturnType<typeof geschichteNeu>, text: string, zeit: number) => notiz(g, text, text.length, zeit);

describe("Änderungsverlauf einer Eingabe", () => {
  it("gruppiert zügiges Tippen zu einem Schritt", () => {
    let g = geschichteNeu("", 0, 0);
    let zeit = 0;
    for (const wort of ["Wo", " liege", " ich", " gerade"]) {
      for (const zeichen of wort) {
        zeit += 80;
        g = tippen(g, g.aktuell.text + zeichen, zeit);
      }
      zeit += 120;
    }
    const sprung = schrittZurück(g);
    expect(sprung?.stand.text).toBe("");
    expect(schrittZurück(sprung!.geschichte)).toBeNull();
  });

  it("eine Pause schließt die Bewegung ab, danach ist der nächste Schritt rückgängig", () => {
    let g = geschichteNeu("", 0, 0);
    g = tippen(g, "Erster Satz", 100);
    g = tippen(g, "Erster Satz Zweiter", 100 + PAUSE_MS + 10);
    const einer = schrittZurück(g);
    expect(einer?.stand.text).toBe("Erster Satz");
    expect(schrittZurück(einer!.geschichte)?.stand.text).toBe("");
  });

  it("umdrehen der Richtung ist ein eigener Schritt", () => {
    let g = geschichteNeu("", 0, 0);
    g = tippen(g, "hallo", 50);
    g = tippen(g, "hall", 90);
    expect(schrittZurück(g)?.stand.text).toBe("hallo");
  });

  it("Einfügen ist immer ein eigener Schritt, auch mitten in einer Bewegung", () => {
    let g = geschichteNeu("", 0, 0);
    g = tippen(g, "a", 50);
    g = tippen(g, `a${"x".repeat(EINFÜGE_SPRUNG)}`, 90);
    expect(schrittZurück(g)?.stand.text).toBe("a");
  });

  it("ein Zeilenumbruch schließt die Bewegung ab", () => {
    let g = geschichteNeu("", 0, 0);
    g = tippen(g, "oben", 50);
    g = notiz(g, "oben\nunten", 9, 90);
    expect(schrittZurück(g)?.stand.text).toBe("oben");
  });

  it("Wiederherstellen geht vorwärts, neue Eingabe verwirft das Vorwärts", () => {
    let g = geschichteNeu("", 0, 0);
    g = tippen(g, "erste", 10);
    g = tippen(g, "erste zweite", 10 + PAUSE_MS + 10);
    const zurück = schrittZurück(g)!;
    const vor = schrittVor(zurück.geschichte)!;
    expect(vor.stand.text).toBe("erste zweite");
    const weiter = tippen(vor.geschichte, "erste zweite dritte", 4_000);
    expect(schrittVor(weiter)).toBeNull();
    expect(schrittZurück(weiter)?.stand.text).toBe("erste zweite");
  });

  it("ohne Stände tut nichts", () => {
    const g = geschichteNeu("nur das", 7, 0);
    expect(schrittZurück(g)).toBeNull();
    expect(schrittVor(g)).toBeNull();
  });

  it("merkt sich höchstens so viele Stände, wie passen", () => {
    let g = geschichteNeu("", 0, 0);
    for (let i = 1; i <= STAPEL_MAX + 20; i += 1) g = tippen(g, `S${i}`, i * (PAUSE_MS + 10));
    expect(g.zurück.length).toBe(STAPEL_MAX);
  });

  it("erkennt die Tasten, aber nicht alles andere", () => {
    const steuern = { ctrlKey: true, metaKey: false, shiftKey: false, altKey: false };
    expect(rückTaste({ ...steuern, key: "z" })).toBe("zurück");
    expect(rückTaste({ ...steuern, key: "Z", shiftKey: true })).toBe("vor");
    expect(rückTaste({ ...steuern, key: "y" })).toBe("vor");
    expect(rückTaste({ ctrlKey: false, metaKey: true, shiftKey: false, altKey: false, key: "z" })).toBe("zurück");
    expect(rückTaste({ ...steuern, key: "a" })).toBeNull();
    expect(rückTaste({ ctrlKey: true, metaKey: false, shiftKey: false, altKey: true, key: "z" })).toBeNull();
    expect(rückTaste({ ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, key: "z" })).toBeNull();
  });
});
