import { describe, expect, it } from "vitest";
import { splitFollowUpLine } from "../../../src/features/chat/domain/followup-line.ts";

describe("chat: die Vorschlagszeile des Modells (domain)", () => {
  it("zieht die Vorschläge aus der letzten Zeile heraus", () => {
    const got = splitFollowUpLine("Deine Tomate braucht mehr Licht.\n\nFolgefragen: Wie gieße ich richtig? | Woran sehe ich zu wenig Licht? | Welche Sorte ist widerstandsfähig?");
    expect(got.text).toBe("Deine Tomate braucht mehr Licht.");
    expect(got.suggestions).toEqual([
      "Wie gieße ich richtig?",
      "Woran sehe ich zu wenig Licht?",
      "Welche Sorte ist widerstandsfähig?",
    ]);
  });

  it("behält höchstens drei und ignoriert leere Stücke", () => {
    const got = splitFollowUpLine("Antwort.\nFolgefragen: Eine? | Zwei? | Drei? | Vier? |  ");
    expect(got.suggestions).toEqual(["Eine", "Zwei", "Drei"]);
    expect(got.text).toBe("Antwort.");
  });

  it("lässt alles unangetastet, was nicht als Vorschlagszeile erkennbar ist", () => {
    expect(splitFollowUpLine("Ganz normaler Text ohne Vorschläge.").suggestions).toEqual([]);
    expect(splitFollowUpLine("Folgefragen sind mir egal.").suggestions).toEqual([]);
    const code = splitFollowUpLine("Antwort.\nFolgefragen: `git status` | Warum?");
    expect(code.suggestions).toEqual(["Warum?"]);
    const mitten = splitFollowUpLine("Folgefragen: Eine? | Zwei?\n\nUnd hier geht die Antwort weiter.");
    expect(mitten.suggestions).toEqual([]);
    expect(mitten.text).toContain("Folgefragen: Eine? | Zwei?");
  });

  it("zeigt dieselbe Frage nicht zweimal", () => {
    const got = splitFollowUpLine("Antwort.\nFolgefragen: Wie oft gießen? | wie oft gießen? | Wann düngen?");
    expect(got.suggestions).toEqual(["Wie oft gießen?", "Wann düngen?"]);
  });

  it("erkennt die englische Form ebenfalls", () => {
    const got = splitFollowUpLine("An answer.\nFollow-ups: Which one first? | What does it cost?");
    expect(got.suggestions).toEqual(["Which one first?", "What does it cost?"]);
  });

  it("verwirft eine Vorschlagsfrage, die die Antwort selbst schon gestellt hat", () => {
    const text = "Der Filter sitzt hinten am Rad.\n\nWie oft solltest du ihn wechseln?\n\nFolgefragen: Wie oft solltest du ihn wechseln? | Was kostet ein neuer Filter?";
    const split = splitFollowUpLine(text);
    expect(split.suggestions).toEqual(["Was kostet ein neuer Filter?"]);
    expect(split.text).not.toContain("Folgefragen:");
  });

  it("lässt das Fragezeichen weg, wenn der Vorschlag kein Fragesatz ist", () => {
    const got = splitFollowUpLine("Antwort.\nFolgefragen: Erklär es genauer? | Welches Fenster nehme ich? | Zeig mir ein Beispiel?");
    expect(got.suggestions).toEqual(["Erklär es genauer", "Welches Fenster nehme ich?", "Zeig mir ein Beispiel"]);
  });
});

describe("chat: die Vorschlagszeile toleranter lesen (Punkt 7)", () => {
  it("liest Fettdruck und Überschrift", () => {
    const got = splitFollowUpLine("Deine Tomate braucht Licht.\n\n### Weiterfragen\n**Wie gieße ich richtig?** | **Woran sehe ich Licht?**");
    expect(got.text).toBe("Deine Tomate braucht Licht.");
    expect(got.suggestions).toEqual(["Wie gieße ich richtig?", "Woran sehe ich Licht?"]);
  });

  it("liest eine Aufzählung unter der Kennzeichnung", () => {
    const got = splitFollowUpLine("Text.\n\nFolgefragen:\n- Wie gieße ich richtig?\n- Woran sehe ich zu wenig Licht?\n1. Welche Sorte ist widerstandsfähig?");
    expect(got.text).toBe("Text.");
    expect(got.suggestions).toEqual([
      "Wie gieße ich richtig?",
      "Woran sehe ich zu wenig Licht?",
      "Welche Sorte ist widerstandsfähig?",
    ]);
  });

  it("kennt das sprachneutrale Kennzeichen", () => {
    const got = splitFollowUpLine("Text.\n\n>> Wie gieße ich richtig? | Licht prüfen?");
    // „Licht prüfen" ist kein Fragesatz — das Fragezeichen vom Modell bleibt deshalb weg.
    expect(got.suggestions).toEqual(["Wie gieße ich richtig?", "Licht prüfen"]);
    expect(got.text).toBe("Text.");
  });

  it("hält eine gewöhnliche Zeile mit Doppelpunkt nicht für Vorschläge", () => {
    const got = splitFollowUpLine("Hinweis: Die Tomate braucht mehr Licht.");
    expect(got.suggestions).toEqual([]);
    expect(got.text).toBe("Hinweis: Die Tomate braucht mehr Licht.");
  });
});
