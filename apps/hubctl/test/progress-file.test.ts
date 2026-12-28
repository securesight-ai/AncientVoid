import { mkdtemp, mkdir, readFile, readdir, rm, symlink, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fingerprintOf, replaceSection, updateProgressFile } from "../src/progress-file.ts";

const FILE = "# Stand\n\n## Login\n\nIn Arbeit.\n\n```md\n## kein Abschnitt\n```\n\n## Suche\n\nFertig, `abc123`.\n";
const next = (text: string, heading: string, body: string, replaces?: string) => {
  const result = replaceSection(text, { heading, body, replaces });
  if (!result.ok) throw new Error(`Konflikt ${result.fingerprint}`);
  return result.text;
};

describe("Abschnitt der Fortschrittsdatei ersetzen (ADR-0174)", () => {
  it("ersetzt genau einen Abschnitt; der Rest bleibt Byte für Byte", () => {
    const old = "In Arbeit.\n\n```md\n## kein Abschnitt\n```";
    expect(next(FILE, "Login", "Fertig, Tests grün.", fingerprintOf(old))).toBe("# Stand\n\n## Login\n\nFertig, Tests grün.\n\n## Suche\n\nFertig, `abc123`.\n");
    expect(next(FILE, "Suche", "Neu.", fingerprintOf("Fertig, `abc123`."))).toBe(FILE.replace("Fertig, `abc123`.", "Neu."));
  });

  it("ein neuer Abschnitt kommt ans Ende, eine leere Datei bekommt eine Überschrift", () => {
    expect(next(FILE, "Export", "Offen.")).toBe(`${FILE}\n## Export\n\nOffen.\n`);
    expect(next("", "Export", "Offen.")).toBe("# Stand\n\n## Export\n\nOffen.\n");
  });

  it("wer den aktuellen Stand nicht nennt, bekommt ihn gezeigt und ändert nichts", () => {
    expect(replaceSection(FILE, { heading: "Suche", body: "Neu." })).toEqual({ ok: false, current: "Fertig, `abc123`.", fingerprint: fingerprintOf("Fertig, `abc123`.") });
    expect(replaceSection(FILE, { heading: "Suche", body: "Neu.", replaces: "00000000" }).ok).toBe(false);
    expect(next(FILE, "Suche", "Fertig, `abc123`.")).toBe(FILE);
  });
});

describe("updateProgressFile", () => {
  let root: string;
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "av-progress-"));
  });
  afterEach(() => rm(root, { recursive: true, force: true }));
  const read = () => readFile(join(root, "PROGRESS.md"), "utf8");

  it("zwanzig Sessions schreiben gleichzeitig: jeder Abschnitt ist da, keine Reste", async () => {
    await writeFile(join(root, "PROGRESS.md"), FILE);
    await Promise.all(Array.from({ length: 20 }, (_, i) => updateProgressFile(root, "PROGRESS.md", { heading: `Session ${i}`, body: `Stand ${i}` })));
    const text = await read();
    for (let i = 0; i < 20; i++) expect(text).toContain(`## Session ${i}\n\nStand ${i}\n`);
    expect(text.startsWith(FILE)).toBe(true);
    expect(await readdir(root)).toEqual(["PROGRESS.md"]);
  });

  it("denselben Abschnitt gleichzeitig: genau eine Änderung gilt, die andere erfährt es", async () => {
    await writeFile(join(root, "PROGRESS.md"), FILE);
    const replaces = fingerprintOf("Fertig, `abc123`.");
    const results = await Promise.allSettled(["A", "B"].map((body) => updateProgressFile(root, "PROGRESS.md", { heading: "Suche", body, replaces })));
    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(await read()).toMatch(/## Suche\n\n[AB]\n$/);
  });

  it("eine verwaiste Sperre hält niemanden auf", async () => {
    await writeFile(join(root, "PROGRESS.md.lock"), "");
    const old = new Date(Date.now() - 60_000);
    await utimes(join(root, "PROGRESS.md.lock"), old, old);
    await updateProgressFile(root, "PROGRESS.md", { heading: "Neu", body: "x" });
    expect(await read()).toContain("## Neu");
  });

  it("lehnt leeren Text, eigene Überschriften und Wege aus dem Projekt ab", async () => {
    const update = (path: string, body: string) => updateProgressFile(root, path, { heading: "X", body });
    await expect(update("PROGRESS.md", "  \n")).rejects.toThrow();
    await expect(update("PROGRESS.md", "a\n## b")).rejects.toThrow();
    await expect(update("../PROGRESS.md", "a")).rejects.toThrow();
    await mkdir(join(root, "innen"));
    const outside = await mkdtemp(join(tmpdir(), "av-aussen-"));
    await symlink(outside, join(root, "innen", "raus"));
    await expect(update("innen/raus/PROGRESS.md", "a")).rejects.toThrow();
    expect(await readdir(outside)).toEqual([]);
    await rm(outside, { recursive: true, force: true });
  });
});
