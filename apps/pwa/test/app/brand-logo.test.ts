import { globSync, readFileSync } from "node:fs";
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
    const paint = declarations(read("src/app/styles/ui/brand-cube.css"), ".brand-cube::before");
    expect(paint).toContain("background: var(--accent)");
    expect(paint).toMatch(/mask:\s*var\(--brand-logo-mask-small\)/);
    const tokens = read("src/app/styles/00-tokens.css");
    const layers = (block: string) => block.match(/--brand-logo-mask:([^;]*);/)?.[1]?.match(/url\("\/assets\/logo-mask\.webp"\)/g) ?? [];
    expect(layers(declarations(tokens, ":root")), "dunkel: der Glow steht frei").toHaveLength(1);
    expect(layers(declarations(tokens, '[data-theme="light"]')), "hell: die Runen tragen auf heller Fläche").toHaveLength(2);
  });

  it("klein liegt die Maske dreifach, das Leuchten gibt es nur im dunklen Thema", () => {
    const tokens = read("src/app/styles/00-tokens.css");
    expect(declarations(tokens, ":root").match(/--brand-logo-mask-small:([^;]*);/)?.[1]?.match(/logo-mask\.webp/g)).toHaveLength(3);
    expect(declarations(tokens, ":root")).toMatch(/--brand-logo-glow: drop-shadow/);
    expect(declarations(tokens, '[data-theme="light"]')).toContain("--brand-logo-glow: none");
  });

  it("jede Logo-Stelle nutzt den gemeinsamen Baustein (AC-P128-17)", () => {
    const uses = globSync("src/**/*.tsx", { cwd: PWA });
    expect(uses.filter((file) => /brand-logo|logo-mask/.test(read(file))), "die Maske zeichnet nur das Stylesheet").toEqual([]);
    const styles = globSync("src/**/*.css", { cwd: PWA }).filter((file) => /url\([^)]*logo-mask/.test(read(file)));
    expect(styles.sort(), "Tokens und Hintergrundebene, sonst niemand").toEqual(["src/app/styles/00-tokens.css", "src/app/styles/67-backdrop.css"]);
    const images = uses.filter((file) => /assets\/logo\.webp/.test(read(file)));
    expect(images, "nur die Kopplungsseite zeigt die animierte Fassung").toEqual(["src/app/PairingLogo.tsx"]);
    for (const file of ["src/app/App.tsx", "src/features/overview/presentation/SessionsModal.tsx", "src/app/workspace/WorkspaceTile.tsx", "src/features/automations/presentation/AutomationsPane.tsx", "src/features/terminal/presentation/TerminalPage.tsx"])
      expect(read(file), file).toMatch(/<span class="brand-cube[ "]/);
  });
});
