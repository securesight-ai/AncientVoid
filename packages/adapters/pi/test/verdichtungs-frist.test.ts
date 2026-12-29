import { describe, expect, it } from "vitest";
import { VERDICHTUNG_FRIST_MS } from "../src/fristen.ts";

/**
 * Die Warteschwelle einer Verdichtung. Zwei Minuten waren zu knapp: pi mit DeepSeek braucht
 * in der Mitte 20 Minuten (Spanne 3–67 Minuten), die Anfrage lief ab und der Kontext blieb voll.
 */
describe("pi: Frist für eine Verdichtung", () => {
  it("liegt über der gemessenen Mitte langsamer Modelle", () => {
    expect(VERDICHTUNG_FRIST_MS).toBeGreaterThanOrEqual(15 * 60_000);
  });

  it("endet irgendwann — eine Verdichtung darf nicht endlos hängen", () => {
    expect(VERDICHTUNG_FRIST_MS).toBeLessThanOrEqual(60 * 60_000);
  });
});
