import { describe, expect, it } from "vitest";
import { parseMarkdown } from "../../src/features/files/domain/render-model.ts";
import { resolveImageSrc } from "../../src/features/files/domain/image-src.ts";

describe("Markdown-Bericht mit relativen Bildern (EPIC-P92 T92.9)", () => {
  it("eine Zeile, die nur ein Bild ist, wird ein Bildblock — Text davor und danach bleibt Absatz", () => {
    expect(parseMarkdown("# Bericht\n\nText.\n![Umsatz](charts/umsatz.png)\nMehr Text.\n\n- Punkt\n")).toEqual([
      { t: "heading", level: 1, inline: [{ t: "text", text: "Bericht" }] },
      { t: "para", inline: [{ t: "text", text: "Text." }] },
      { t: "img", alt: "Umsatz", src: "charts/umsatz.png" },
      { t: "para", inline: [{ t: "text", text: "Mehr Text." }] },
      { t: "list", ordered: false, items: [[{ t: "text", text: "Punkt" }]] },
    ]);
    // Ein Bild mitten im Satz bleibt Text (kein Raten).
    expect(parseMarkdown("Siehe ![x](a.png) hier.")[0]).toMatchObject({ t: "para" });
  });

  it("resolveImageSrc: relativ zur Datei, .. innerhalb des Zielorts, nie per Schema, absolut oder über die Wurzel", () => {
    expect(resolveImageSrc("output/bericht", "charts/umsatz.png")).toBe("output/bericht/charts/umsatz.png");
    expect(resolveImageSrc("output/bericht", "../ shared/a.png".replace(" ", ""))).toBe("output/shared/a.png");
    expect(resolveImageSrc("", "a.png")).toBe("a.png");
    expect(resolveImageSrc("output", "../../a.png")).toBeNull();
    expect(resolveImageSrc("output", "/etc/a.png")).toBeNull();
    expect(resolveImageSrc("output", "https://evil.invalid/a.png")).toBeNull();
    expect(resolveImageSrc("output", "data:image/png;base64,AAAA")).toBeNull();
  });
});
