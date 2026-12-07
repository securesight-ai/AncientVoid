import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Das Kopfzeilen-Logo trägt die Akzentfarbe: die Weiße-Fassung liegt nur noch als
 * Alphamaske (`logo-mask.webp`), die Fläche darunter ist `--accent`. Dieser Vertrag
 * ersetzt acht Farbdateien — kommt wieder ein fest eingefärbtes Bild herein, ist das
 * Logo von der Akzentfarbe getrennt, und der Test wird rot.
 */
const PWA = resolve(import.meta.dirname, "../..");
const read = (rel: string) => readFileSync(join(PWA, rel), "utf8");
const declarations = (css: string, selector: string) => new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? "";

describe("Kopfzeilen-Logo folgt der Akzentfarbe", () => {
  it("die Maske liegt als WebP mit Alphakanal und 256 × 256 Pixeln bei den Produktassets", () => {
    const buf = readFileSync(join(PWA, "public/assets/logo-mask.webp"));
    expect(buf.subarray(0, 4).toString("ascii")).toBe("RIFF");
    expect(buf.subarray(8, 12).toString("ascii")).toBe("WEBP");
    // VP8X: ein Byte Flags (Bit 4 = Alphakanal), drei reservierte Bytes, dann Breite − 1 und Höhe − 1 je 24 Bit.
    expect(buf.subarray(12, 16).toString("ascii")).toBe("VP8X");
    expect(buf[20]! & 0b1_0000, "Alphakanal-Flag in VP8X").not.toBe(0);
    const side = (at: number) => 1 + buf[at]! + ((buf[at + 1]! << 8) | (buf[at + 2]! << 16));
    expect([side(24), side(27)]).toEqual([256, 256]);
    expect(buf.includes(Buffer.from("ALPH")), "Alphakanal ist enthalten").toBe(true);
  });

  it("die Fläche unter der Maske ist --accent; hell trägt die Maske doppelt", () => {
    const paint = declarations(read("src/app/styles/21-icon-rail.css"), ".brand-logo");
    expect(paint).toContain("background: var(--accent)");
    expect(paint).toMatch(/mask:\s*var\(--brand-logo-mask\)/);
    const tokens = read("src/app/styles/00-tokens.css");
    const layers = (block: string) => block.match(/--brand-logo-mask:([^;]*);/)?.[1]?.match(/url\("\/assets\/logo-mask\.webp"\)/g) ?? [];
    expect(layers(declarations(tokens, ":root")), "dunkel: der Glow steht frei").toHaveLength(1);
    expect(layers(declarations(tokens, '[data-theme="light"]')), "hell: die Runen tragen auf heller Fläche").toHaveLength(2);
  });

  it("App.tsx zeichnet das Logo als Maskenelement, nicht als fest eingefärbte Bilddatei", () => {
    const app = read("src/app/App.tsx");
    expect(app).toContain('class="brand-logo"');
    expect(app).not.toContain('src="/assets/logo.webp"');
  });
});
