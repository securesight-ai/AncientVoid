import { describe, expect, it } from "vitest";
import type { ArtifactRef } from "@ancientvoid/contracts";
import { artifactGlyph, artifactHasThumb } from "../../src/features/session/presentation/Artifacts.tsx";

const ref = (teil: Partial<ArtifactRef>): ArtifactRef => ({ name: "x.bin", path: "output/x.bin", mimeType: "application/octet-stream", bytes: 10, family: null, origin: "found", hash: null, ...teil });

describe("Ergebnis-Karten (EPIC-P92 T92.4)", () => {
  it("Miniatur nur für Passives: Bilder und SVG — HTML, Mermaid und PDF holen keine Bytes in den Chat", () => {
    expect(artifactHasThumb(ref({ name: "a.png", family: "image" }))).toBe(true);
    expect(artifactHasThumb(ref({ name: "a.svg", family: null }))).toBe(true);
    expect(artifactHasThumb(ref({ name: "a.html", family: "text" }))).toBe(false);
    expect(artifactHasThumb(ref({ name: "a.mmd", family: "text" }))).toBe(false);
    expect(artifactHasThumb(ref({ name: "a.pdf", family: "pdf" }))).toBe(false);
  });

  it("Glyphe nach Art: Archiv, Tabelle, Dokument, Bild, Audio, Video — sonst Büroklammer", () => {
    expect(artifactGlyph(ref({ name: "paket.zip" }))).toBe("🗜️");
    expect(artifactGlyph(ref({ name: "daten.xlsx" }))).toBe("📊");
    expect(artifactGlyph(ref({ name: "bericht.md" }))).toBe("📝");
    expect(artifactGlyph(ref({ name: "shot.png", family: "image" }))).toBe("🖼️");
    expect(artifactGlyph(ref({ name: "report.pdf", family: "pdf" }))).toBe("📕");
    expect(artifactGlyph(ref({ name: "sprache.wav", family: "audio" }))).toBe("🎧");
    expect(artifactGlyph(ref({ name: "clip.mp4", family: "video" }))).toBe("🎬");
    expect(artifactGlyph(ref({ name: "roh.bin" }))).toBe("📎");
  });
});
