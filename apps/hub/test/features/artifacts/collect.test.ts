import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ARTIFACTS_MAX } from "@ancientvoid/contracts";
import { collectArtifacts, namedPathsOfText, relativeHint, writtenPathsOfToolUse } from "../../../src/composition/artifacts.ts";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==", "base64");
const ALT = new Date("2026-01-01T00:00:00Z");
const sha = (bytes: Buffer | string): string => createHash("sha256").update(bytes).digest("hex");

function repo(): { dir: string; base: string; git: (...a: string[]) => void } {
  const dir = mkdtempSync(join(tmpdir(), "av-p92-"));
  const git = (...a: string[]) => execFileSync("git", ["-C", dir, "-c", "user.email=t@t", "-c", "user.name=t", ...a], { stdio: "ignore" });
  git("init", "-q", "-b", "main");
  writeFileSync(join(dir, ".gitignore"), "output/\nnode_modules/\n");
  writeFileSync(join(dir, "alt.txt"), "alt\n");
  writeFileSync(join(dir, "tracked.txt"), "v1\n");
  git("add", "-A");
  git("commit", "-q", "-m", "init");
  return { dir, base: execFileSync("git", ["-C", dir, "rev-parse", "HEAD"], { encoding: "utf8" }).trim(), git };
}

function file(dir: string, path: string, bytes: Buffer | string, alt = false): void {
  mkdirSync(join(dir, path, ".."), { recursive: true });
  writeFileSync(join(dir, path), bytes);
  if (alt) utimesSync(join(dir, path), ALT, ALT);
}

const window = () => ({ sinceMs: Date.now() - 60_000, untilMs: Date.now() + 1000 });

describe("collectArtifacts — was ein Zug im Arbeitsordner erzeugt hat (EPIC-P92 T92.2)", () => {
  it("findet eine neue Datei im ignorierten Ausgabeordner, nicht aber alte oder getrackt-geänderte", async () => {
    const { dir } = repo();
    file(dir, "output/chart.png", PNG);
    file(dir, "output/alt.png", PNG, true);
    writeFileSync(join(dir, "tracked.txt"), "v2\n");
    const result = await collectArtifacts({ root: dir, sessionId: "s1", ...window() });
    expect(result.artifacts.map((a) => a.path)).toEqual(["output/chart.png"]);
    expect(result.artifacts[0]).toMatchObject({ origin: "found", family: "image", mimeType: "image/png", bytes: PNG.length, hash: sha(PNG) });
    expect(result).toMatchObject({ omitted: 0, reason: null });
  });

  it("zählt eine seit der Basis committete Datei als neu", async () => {
    const { dir, base, git } = repo();
    file(dir, "output/bericht.pdf", "%PDF-1.4\n%%EOF");
    git("add", "-f", "output/bericht.pdf");
    git("commit", "-q", "-m", "bericht");
    expect((await collectArtifacts({ root: dir, sessionId: "s1", ...window() })).artifacts).toEqual([]);
    const result = await collectArtifacts({ root: dir, sessionId: "s1", ...window(), addedSinceRef: base });
    expect(result.artifacts.map((a) => [a.path, a.family])).toEqual([["output/bericht.pdf", "pdf"]]);
  });

  it("lässt Quelltext, Bau-Ordner, Verstecke und Sperrdateien draußen — Benennung hebt das auf", async () => {
    const { dir } = repo();
    file(dir, "src/neu.ts", "export const x = 1;\n");
    file(dir, "node_modules/pkg/logo.png", PNG);
    file(dir, "coverage/summary.png", PNG);
    file(dir, ".hidden/shot.png", PNG);
    file(dir, "package-lock.json", "{}");
    file(dir, "output/run.log", "x");
    file(dir, "tools/gen.py", "print(1)\n");
    const result = await collectArtifacts({ root: dir, sessionId: "s1", ...window(), named: ["tools/gen.py"] });
    expect(result.artifacts.map((a) => [a.path, a.origin])).toEqual([["tools/gen.py", "named"]]);
  });

  it("bevorzugt Benennung vor Schreib-Werkzeug vor Fund und überschreitet ARTIFACTS_MAX nie", async () => {
    const { dir } = repo();
    file(dir, "output/z-named.png", PNG);
    file(dir, "output/b-written.png", PNG);
    for (let i = 0; i < ARTIFACTS_MAX + 2; i++) file(dir, `docs/bild-${String(i).padStart(2, "0")}.png`, PNG);
    const result = await collectArtifacts({
      root: dir,
      sessionId: "s1",
      ...window(),
      written: ["output/b-written.png"],
      named: ["output/z-named.png"],
      knownHashes: new Set(),
    });
    expect(result.artifacts).toHaveLength(ARTIFACTS_MAX);
    expect(result.artifacts[0]).toMatchObject({ path: "output/z-named.png", origin: "named" });
    expect(result.artifacts[1]).toMatchObject({ path: "output/b-written.png", origin: "written" });
    expect(result.omitted).toBe(4); // 16 Kandidaten: 14 Funde, 1 geschrieben, 1 benannt
  });

  it("zeigt eine Datei mit schon gezeigtem Hash nicht wieder — Benannte schon", async () => {
    const { dir } = repo();
    file(dir, "output/dasselbe.png", PNG);
    file(dir, "output/benannt.png", PNG);
    const result = await collectArtifacts({ root: dir, sessionId: "s1", ...window(), named: ["output/benannt.png"], knownHashes: new Set([sha(PNG)]) });
    expect(result.artifacts.map((a) => a.path)).toEqual(["output/benannt.png"]);
  });

  it("folgt keinem Pfad nach draußen: Flucht, absolut fremd, Symlink", async () => {
    const { dir } = repo();
    symlinkSync("/etc/passwd", join(dir, "output-link"));
    mkdirSync(join(dir, "output"), { recursive: true });
    symlinkSync("/etc/passwd", join(dir, "output/passwd.png"));
    file(dir, "output/ok.png", PNG);
    const result = await collectArtifacts({
      root: dir,
      sessionId: "s1",
      ...window(),
      named: ["../../etc/passwd", "/etc/passwd", "output/passwd.png", "/\0x"],
      written: ["output-link"],
    });
    expect(result.artifacts.map((a) => a.path)).toEqual(["output/ok.png"]);
  });

  it("nimmt absolute Hinweise nur innerhalb der Wurzel", () => {
    expect(relativeHint("/tmp/proj", "/tmp/proj/output/a.png")).toBe("output/a.png");
    expect(relativeHint("/tmp/proj", "./output/a.png")).toBe("output/a.png");
    expect(relativeHint("/tmp/proj", "/etc/passwd")).toBeNull();
    expect(relativeHint("/tmp/proj", "output/../a.png")).toBeNull();
    expect(relativeHint("/tmp/proj", "")).toBeNull();
  });

  it("ohne Git zählt das Zeitfenster allein", async () => {
    const dir = mkdtempSync(join(tmpdir(), "av-p92-nogit-"));
    file(dir, "out/a.csv", "a;b\n1;2\n");
    file(dir, "out/alt.csv", "a;b\n", true);
    const result = await collectArtifacts({ root: dir, sessionId: "s1", ...window() });
    expect(result.artifacts.map((a) => [a.path, a.family, a.mimeType])).toEqual([["out/a.csv", "text", "text/plain"]]);
  });

  it("bricht ehrlich ab: Zeitbudget und Dateigrenze stehen im Grund", async () => {
    const { dir } = repo();
    file(dir, "output/a.png", PNG);
    file(dir, "output/b.png", PNG);
    expect((await collectArtifacts({ root: dir, sessionId: "s1", ...window(), budgetMs: 0 })).reason).toBe("Zeitbudget überschritten");
    const knapp = await collectArtifacts({ root: dir, sessionId: "s1", ...window(), maxFiles: 1 });
    expect(knapp.reason).toBe("Dateigrenze erreicht");
    // Der Fund bricht nach der ersten Datei ab — mehr als eine kann es nicht zeigen.
    expect(knapp.artifacts.length).toBeLessThanOrEqual(1);
  });
});

describe("Signale aus dem Ereignisstrom", () => {
  it("writtenPathsOfToolUse: Schreib-Werkzeuge aller Familien, Pfadschlüssel tolerant", () => {
    const use = (payload: Record<string, unknown>) => ({ type: "tool_use", payload });
    expect(writtenPathsOfToolUse(use({ name: "Write", input: { file_path: "output/a.md" } }))).toEqual(["output/a.md"]);
    expect(writtenPathsOfToolUse(use({ name: "write", input: { path: "output/a.md" } }))).toEqual(["output/a.md"]);
    expect(writtenPathsOfToolUse(use({ tool: "create", input: { filePath: "output/a.md" } }))).toEqual(["output/a.md"]);
    expect(writtenPathsOfToolUse(use({ name: "mcp__x__create_file", input: JSON.stringify({ path: "output/a.md" }) }))).toEqual(["output/a.md"]);
    expect(writtenPathsOfToolUse(use({ name: "Edit", input: { files: ["a.md", "b.md"] } }))).toEqual(["a.md", "b.md"]);
    expect(writtenPathsOfToolUse(use({ name: "read", input: { file_path: "output/a.md" } }))).toEqual([]);
    expect(writtenPathsOfToolUse(use({ name: "bash", input: { command: "echo hi > out.txt" } }))).toEqual([]);
    expect(writtenPathsOfToolUse({ type: "tool_result", payload: { name: "Write", input: { path: "a" } } })).toEqual([]);
  });

  it("namedPathsOfText: relative Markdown-Links und Pfade in Backticks — keine URLs, Routen, Befehle", () => {
    const text = [
      "Fertig. [Bericht (PDF)](output/bericht.pdf) und ![Chart](output/chart.png \"Groesse\")",
      "Siehe https://example.invalid/x.pdf, #/sessions/abc/datei/x.md und [weiter](mailto:a@b.c).",
      "Gespeichert unter: `output/daten.csv` — laufen mit `npm test` (siehe `README`).",
    ].join("\n");
    expect(namedPathsOfText(text)).toEqual(["output/bericht.pdf", "output/chart.png", "output/daten.csv"]);
    expect(namedPathsOfText("[Beleg](Beleg neu.pdf) und ![Seite](v/seite 1.jpg), aber [kein Pfad](nur ein Satz)")).toEqual(["Beleg neu.pdf", "v/seite 1.jpg"]);
    expect(namedPathsOfText("[flucht](../a.png) [abs](/a.png) [schema](data:image/png;base64,AAAA)")).toEqual([]);
  });
});
