import { describe, expect, it } from "vitest";
import { zusatzAnfordern } from "../../../src/features/chat/domain/folgefragen-luecke.ts";

/**
 * Schritt 9, Fläche: die Zusatzanfrage ist kein Dauerbetrieb. Sie läuft nur, wenn die Antwort nichts
 * selbst vorschlägt, die Sitzung ruht und für diese Antwort noch niemand gefragt hat.
 */
describe("Zusatzanfrage nur bei Lücke (Schritt 9)", () => {
  it("fragt nur, wenn die Lücke wirklich offen ist", () => {
    expect(zusatzAnfordern({ ruht: true, luecke: true, bereitsGeholt: false })).toBe(true);
    expect(zusatzAnfordern({ ruht: false, luecke: true, bereitsGeholt: false })).toBe(false);
    expect(zusatzAnfordern({ ruht: true, luecke: false, bereitsGeholt: false })).toBe(false);
    expect(zusatzAnfordern({ ruht: true, luecke: true, bereitsGeholt: true })).toBe(false);
  });
});
