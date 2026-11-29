import { describe, expect, it } from "vitest";
import { ARTIFACTS_MAX, ArtifactRef, SessionArtifactSavedPayload, SessionArtifactsPayload, isCodePath, policyFor } from "../../src/index.ts";

const ref = (teil: Partial<ArtifactRef> = {}): ArtifactRef => ({
  name: "bericht.pdf",
  path: "output/bericht.pdf",
  mimeType: "application/pdf",
  bytes: 120_000,
  family: "pdf",
  origin: "found",
  hash: "a".repeat(64),
  ...teil,
});

describe("ArtifactRef — der Vertrag für Ergebnisse im Chat (EPIC-P92 T92.1)", () => {
  it("ist ein reiner Verweis: zwölf Ergebnisse bleiben weit unter K5", () => {
    const payload = SessionArtifactsPayload.parse({ kind: "session.artifacts", artifacts: Array.from({ length: ARTIFACTS_MAX }, (_, i) => ref({ path: `output/chart-${i}.png`, name: `chart-${i}.png` })), omitted: 0, reason: null });
    expect(Buffer.byteLength(JSON.stringify(payload), "utf8")).toBeLessThan(4096);
  });

  it("lehnt Pfade ab, die aus dem Arbeitsordner führen", () => {
    for (const path of ["/etc/passwd", "../x.png", "a/../../b.png", "a\\b.png", "a\0b"]) {
      expect(ArtifactRef.safeParse(ref({ path })).success, path).toBe(false);
    }
    expect(ArtifactRef.safeParse(ref({ path: "output/bericht.pdf" })).success).toBe(true);
  });

  it("lehnt mehr als ARTIFACTS_MAX Verweise ab — der Rest gehört nach `omitted`", () => {
    const many = Array.from({ length: ARTIFACTS_MAX + 1 }, (_, i) => ref({ path: `o/${i}.png` }));
    expect(SessionArtifactsPayload.safeParse({ kind: "session.artifacts", artifacts: many, omitted: 0, reason: null }).success).toBe(false);
  });

  it("attachmentId ist ein sha256 — kein Pfad, kein Freitext", () => {
    expect(SessionArtifactSavedPayload.safeParse({ kind: "session.artifact_saved", path: "output/a.png", attachmentId: "abc" }).success).toBe(false);
    expect(SessionArtifactSavedPayload.safeParse({ kind: "session.artifact_saved", path: "output/a.png", attachmentId: "b".repeat(64) }).success).toBe(true);
  });

  it("isCodePath: Quelltext ist Schritt, Daten und Dokumente sind Ergebnis", () => {
    for (const p of ["src/a.ts", "app/Main.kt", "scripts/build.sh", "Dockerfile", "lib/util.py", "x.gradle.kts", "migrations/001.sql"]) expect(isCodePath(p), p).toBe(true);
    for (const p of ["output/report.md", "data/export.json", "config.yaml", "output/chart.png", "dist/app", "notes.txt", "Makefile.md"]) expect(isCodePath(p), p).toBe(false);
  });

  it("Policy artifacts.save: Mensch und Flotte tun, Agent stellt Antrag, der Rest schweigt", () => {
    expect(policyFor("artifacts.save", "pixel-9")).toBe("allow");
    expect(policyFor("artifacts.save", "fleet:home")).toBe("allow");
    expect(policyFor("artifacts.save", "agent:pi")).toBe("approve");
    for (const label of ["bridge:s1", "companion:pc", "display:nyx"]) expect(policyFor("artifacts.save", label), label).toBe("deny");
    // Die Tür für Agenten bleibt zu: Upload ist und bleibt Menschen-Sache.
    expect(policyFor("attachments.upload", "agent:pi")).toBe("deny");
  });
});
