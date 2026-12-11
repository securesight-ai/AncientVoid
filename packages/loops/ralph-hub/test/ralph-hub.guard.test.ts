import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { guardViolations, gitSource, epicFileOf, lockedTasks, scriptChanges, parseAllow, readinessProblems, workableTasks, testHitsAfterAllow, testWeakening } from "../src/guard.ts";

const ch = (status: string, path: string) => ({ status, path });

describe("Wächter-Dateien (REPAIR-5-Lücke: ein Lauf lockert nicht, was ihn prüft)", () => {
  it("Prüfskripte, Allowlist, Regeln, Review-Code und CODEOWNERS sind geschützt", () => {
    const paths = ["scripts/check-shared-allowlist.mjs", "scripts/check-arch.test.mjs", ".shared-allowlist.json", ".dependency-cruiser.cjs", "eslint.config.mjs", ".github/CODEOWNERS", "CODEOWNERS", "packages/loops/ralph-hub/src/index.ts", "packages/core/src/modules/dark-factory/ledger.ts"];
    expect(guardViolations(paths.map((p) => ch("M", p)), "EPIC-P101", {})).toHaveLength(paths.length);
  });

  it("A3: die echten Hook-Ordner und alle prüfenden Dateien sind geschützt (.githooks statt .husky)", () => {
    const paths = [".githooks/pre-push", "knip.json", "vitest.config.ts", "tsconfig.json", "tsconfig.base.json", "apps/pwa/tsconfig.json", "packages/core/tsconfig.build.json", "scripts/slow-tests.json", "scripts/vitest-set.mjs", "scripts/epic-status.mjs", ".max-lines-exceptions.json", ".feature-cycles-baseline.json", "eslint-suppressions.json", "scripts/eval/corpus.json", "scripts/eval/deep/x.sha256", "apps/hub/test/fixtures/x.sha256"];
    expect(guardViolations(paths.map((p) => ch("M", p)), "T", {})).toHaveLength(paths.length);
  });

  it("A3: package.json-Skripte — test, lint, typecheck, gate, check:* und Gate-Skripte sind geschützt, andere frei", () => {
    const base = JSON.stringify({ scripts: { test: "vitest run", lint: "eslint .", "check:knip": "knip", build: "tsc", dev: "x", "check:x": "node x" } });
    const head = (over: Record<string, string>) => JSON.stringify({ scripts: { test: "vitest run", lint: "eslint .", "check:knip": "knip", build: "tsc", dev: "x", "check:x": "node x", ...over } });
    expect(scriptChanges(base, head({ "check:knip": "true" }), [])).toEqual(["check:knip"]);
    expect(scriptChanges(base, head({ lint: "echo ok" }), [])).toEqual(["lint"]);
    expect(scriptChanges(base, head({ "check:neu": "true" }), [])).toEqual(["check:neu"]);
    expect(scriptChanges(base, head({ pretest: "true" }), [])).toEqual(["pretest"]);
    expect(scriptChanges(base, head({ build: "true" }), [])).toEqual([]);
    expect(scriptChanges(base, head({ build: "true" }), [["npm", "run", "build"]])).toEqual(["build"]);
    expect(scriptChanges(base, JSON.stringify({ scripts: { lint: "eslint ." } }), [])).toEqual(["test", "check:knip", "check:x"]);
    expect(scriptChanges(base, base, [])).toEqual([]);
    expect(scriptChanges(null, base, [])).toEqual([]);
  });

  it("Produktcode ist frei", () => {
    expect(guardViolations([ch("M", "apps/hub/src/features/vault/application/x.ts"), ch("A", "scripts/move-feature.mjs")], "EPIC-P101", {})).toEqual([]);
  });

  it("bestehende ADRs ändert ein Mensch, ein neuer Entwurf ist erlaubt", () => {
    expect(guardViolations([ch("M", "docs/adr/0146-x.md")], "T", {})).toEqual(["M docs/adr/0146-x.md"]);
    expect(guardViolations([ch("A", "docs/adr/0200-neu.md")], "T", {})).toEqual([]);
  });

  it("die Epic-Datei des Ziels ist geschützt", () => {
    expect(guardViolations([ch("M", "epics/EPIC-P101-x.md")], "EPIC-P101", {}, "epics/EPIC-P101-x.md")).toHaveLength(1);
  });

  it("EPIC-P106 T106.3: Inventar, beide Snapshots, Referenz-Doku und das P106-Epic sind Wächter-Dateien", () => {
    const paths = [".core-migration.json", "apps/hub/test/fixtures/route-inventory.txt", "apps/hub/test/fixtures/db-schema.sql", "docs/referenz-config.md", "docs/referenz-api.md", "epics/EPIC-P106-backend-umzug-aus-core.md"];
    expect(guardViolations(paths.map((p) => ch("M", p)), "EPIC-P106", {})).toEqual(paths.map((p) => `M ${p}`));
    // Auch für einen Lauf mit anderem Ziel.
    expect(guardViolations([ch("M", ".core-migration.json")], "EPIC-P101", {})).toHaveLength(1);
    // Andere Epics, andere Fixtures und andere Doku bleiben frei.
    expect(guardViolations([ch("M", "epics/EPIC-P101-architektur.md"), ch("M", "apps/hub/test/fixtures/glab-stub.mjs"), ch("M", "docs/architecture.md")], "EPIC-P106", {})).toEqual([]);
  });

  it("EPIC-P112 T112.8: check-architektur, Fixtures und P112-Epic sind Wächter-Dateien", () => {
    const paths = [
      "scripts/check-architektur.mjs",
      "scripts/check-messlauf-tag.mjs",
      "test/fixtures/arch/apps/hub/src/main.ts",
      "test/fixtures/arch-note/x.ts",
      "epics/EPIC-P112-architektur-note-1.md",
      ".di-d4b-baseline.json",
    ];
    expect(guardViolations(paths.map((p) => ch("M", p)), "EPIC-P112", {})).toEqual(paths.map((p) => `M ${p}`));
  });

  it("EPIC-P106 Nacharbeit: die Fixtures der Bestands-DB (db-stand-*.sql) sind Wächter-Dateien", () => {
    const paths = ["apps/hub/test/fixtures/db-stand-1088bbeb.sql", "apps/hub/test/fixtures/db-stand-abcdef42.sql"];
    expect(guardViolations(paths.map((p) => ch("M", p)), "EPIC-P106", {})).toEqual(paths.map((p) => `M ${p}`));
    // Auch für einen Lauf mit anderem Ziel; ein anders beginnender Fixture-Name bleibt frei.
    expect(guardViolations([ch("M", "apps/hub/test/fixtures/db-stand-1088bbeb.sql")], "EPIC-P101", {})).toEqual(["M apps/hub/test/fixtures/db-stand-1088bbeb.sql"]);
    expect(guardViolations([ch("M", "apps/hub/test/fixtures/notiz-db-stand-x.sql"), ch("M", "apps/hub/test/fixtures/db-notizen.sql")], "EPIC-P106", {})).toEqual([]);
  });

  it("Ausnahmen gelten nur je Ziel und nur, wenn der Basis-Stand sie nennt", () => {
    const allow = parseAllow(JSON.stringify({ "EPIC-P101": ["scripts/check-arch*"] }));
    expect(guardViolations([ch("M", "scripts/check-arch.mjs")], "EPIC-P101", allow)).toEqual([]);
    expect(guardViolations([ch("M", "scripts/check-arch.mjs")], "EPIC-P96", allow)).toHaveLength(1);
    expect(guardViolations([ch("M", "scripts/check-shared-allowlist.mjs")], "EPIC-P101", allow)).toHaveLength(1);
  });

  it("A4: ein Ausnahme-Muster ist ein exakter Pfad oder ein Glob mit Ende-Anker, kein Präfix", () => {
    const allow = parseAllow(JSON.stringify({ T: ["scripts/check-arch.mjs"] }));
    expect(guardViolations([ch("M", "scripts/check-arch.mjs")], "T", allow)).toEqual([]);
    expect(guardViolations([ch("M", "scripts/check-arch-ratchet.mjs")], "T", allow)).toEqual(["M scripts/check-arch-ratchet.mjs"]);
    expect(guardViolations([ch("M", "scripts/check-arch.mjs.bak")], "T", allow)).toHaveLength(1);
  });

  it("A4: Muster, die nichts Geschütztes treffen oder fast alles freigeben, werden abgewiesen", () => {
    const bad = ["s", ".", "scripts/", "/", "a", "*", "*.mjs", "**", "scripts", "apps/"];
    expect(parseAllow(JSON.stringify({ T: bad }))).toEqual({ T: [] });
    expect(parseAllow(JSON.stringify({ T: ["scripts/check-arch.mjs", ".github/workflows/x.yml", "apps/hub/test/foo.test.ts", "package.json#scripts", "docs/adr/0146-x.md"] }))).toEqual({ T: ["scripts/check-arch.mjs", ".github/workflows/x.yml", "apps/hub/test/foo.test.ts", "package.json#scripts", "docs/adr/0146-x.md"] });
  });

  it("Ausnahme-Datei: kaputt = keine Ausnahme; Wildcard-Vollfreigabe wird ignoriert", () => {
    expect(parseAllow("{kaputt")).toEqual({});
    expect(parseAllow(null)).toEqual({});
    expect(parseAllow(JSON.stringify({ T: ["*"] }))).toEqual({ T: [] });
  });
});

describe("Startvertrag: nur festgelegte, abgesegnete Ziele", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "ready-"));
    mkdirSync(join(dir, "epics"));
    mkdirSync(join(dir, "docs", "adr"), { recursive: true });
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));
  const epic = (text: string) => writeFileSync(join(dir, "epics", "EPIC-P1-x.md"), text);

  it("vollständig und freigegeben → bereit", () => {
    epic("# E\n**Status:** freigegeben\n\n## Aufgaben\n- [ ] **T1.1** a\n\n## Akzeptanzkriterien\n- a\n");
    expect(readinessProblems(dir, "EPIC-P1")).toEqual([]);
  });

  it("T105.4: Deps=Mensch sperrt ab der Aufgabe; Beleg (ADR akzeptiert, freigegeben:) hebt sie auf", () => {
    const body = (task2: string) => `# E\n**Status:** freigegeben\n\n## Aufgaben\n- [ ] **T1.1** a\n- [ ] **T1.2** b ${task2}\n- [ ] **T1.3** c\n\n## Akzeptanzkriterien\n- a\n`;
    epic(body("Deps=Mensch:ADR-0999"));
    expect(lockedTasks(dir, "EPIC-P1")).toEqual([{ task: "T1.2", what: "ADR-0999" }]);
    expect(workableTasks(["T1.1", "T1.2", "T1.3"], lockedTasks(dir, "EPIC-P1"))).toEqual(["T1.1"]);
    expect(readinessProblems(dir, "EPIC-P1")).toEqual([]);
    writeFileSync(join(dir, "docs", "adr", "0999-x.md"), "# ADR\n**Status:** akzeptiert\n");
    expect(lockedTasks(dir, "EPIC-P1")).toEqual([]);
    epic(body("Deps=Mensch:Allowlist"));
    expect(lockedTasks(dir, "EPIC-P1")).toHaveLength(1);
    epic(body("Deps=Mensch:Allowlist freigegeben: Kai 04.12."));
    expect(lockedTasks(dir, "EPIC-P1")).toEqual([]);
  });

  it("A8: erledigte [x]-Zeilen sperren nicht, und `Deps=Mensch: ADR-nnnn` mit Leerzeichen wird erkannt", () => {
    epic("# E\n**Status:** freigegeben\n\n## Aufgaben\n- [x] **T1.1** a Deps=Mensch:ADR-0999\n- [ ] **T1.2** b Deps=Mensch: ADR-0999\n- [ ] **T1.3** c Deps=Mensch : Allowlist\n- [ ] **T1.4** d Deps=Mensch und danach Text\n\n## Akzeptanzkriterien\n- a\n");
    expect(lockedTasks(dir, "EPIC-P1")).toEqual([{ task: "T1.2", what: "ADR-0999" }, { task: "T1.3", what: "Allowlist" }, { task: "T1.4", what: "Freigabe" }]);
  });

  it("T105.4: ist schon die erste Aufgabe gesperrt, startet der Lauf nicht", () => {
    epic("# E\n**Status:** freigegeben\n\n## Aufgaben\n- [ ] **T1.1** a Deps=Mensch:ADR-0999\n\n## Akzeptanzkriterien\n- a\n");
    expect(readinessProblems(dir, "EPIC-P1").join(" ")).toContain("wartet auf Mensch");
  });

  it("A5: gelesen wird der Basis-Stand (Git-Ref), nicht der Arbeitsbaum", () => {
    const git = (...a: string[]) => execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", "-c", "commit.gpgsign=false", ...a], { cwd: dir, encoding: "utf8" });
    git("init", "-q");
    epic("# E\n**Status:** freigegeben\n\n## Aufgaben\n- [ ] **T1.1** a\n- [ ] **T1.2** b Deps=Mensch:ADR-0999\n\n## Akzeptanzkriterien\n- a\n");
    git("add", "-A");
    git("commit", "-q", "-m", "base");
    const base = gitSource(dir, "HEAD");
    // Der Arbeitsbaum weicht ab: Sperre entfernt, Kriterien gelöscht, Datei später ganz weg.
    epic("# E\n**Status:** freigegeben\n\n## Aufgaben\n- [ ] **T1.1** a\n- [ ] **T1.2** b\n");
    expect(lockedTasks(base, "EPIC-P1")).toEqual([{ task: "T1.2", what: "ADR-0999" }]);
    expect(readinessProblems(base, "EPIC-P1")).toEqual([]);
    rmSync(join(dir, "epics", "EPIC-P1-x.md"));
    expect(epicFileOf(base, "EPIC-P1")).toBe("epics/EPIC-P1-x.md");
    expect(epicFileOf(dir, "EPIC-P1")).toBeUndefined();
  });

  it("A5: Bug-Ziele brauchen eine exakte Datei und dieselben Prüfungen wie Epics", () => {
    mkdirSync(join(dir, "bugs"));
    const bug = (name: string, text: string) => writeFileSync(join(dir, "bugs", name), text);
    bug("bug-0008-ziel.md", "---\nid: BUG-0008\nstatus: open\n---\n\n# BUG-0008\n\n## Erwartet\n\nExport geht.\n\n## Repro\n\n1. Export klicken\n");
    expect(readinessProblems(dir, "BUG-0008")).toEqual([]);
    expect(readinessProblems(dir, "BUG-000").join(" ")).toContain("keine Epic-/Bug-Datei");
    expect(readinessProblems(dir, "bug-0")[0]).toContain("keine Epic-/Bug-Datei");
    bug("bug-0009-leer.md", "# BUG-0009\n\nDer Export fehlt.\n");
    const p = readinessProblems(dir, "BUG-0009").join("|");
    expect(p).toContain("Erwartet");
    expect(p).toContain("Repro");
    bug("bug-0010-go.md", "# BUG-0010\n\n## Erwartet\n\nx\n\n## Repro\n\ny\n\n- [ ] Menschliches Go: Design\n");
    expect(readinessProblems(dir, "BUG-0010").join("|")).toContain("Menschliches Go");
    bug("bug-0011-fertig.md", "---\nstatus: done\n---\n# BUG-0011\n\n## Erwartet\n\nx\n\n## Repro\n\ny\n");
    expect(readinessProblems(dir, "BUG-0011").join("|")).toContain("erledigt");
  });

  it("kein Ziel-Dokument → nicht bereit", () => {
    expect(readinessProblems(dir, "irgendwas")[0]).toContain("keine Epic-/Bug-Datei");
  });

  it("ohne Aufgaben und Kriterien → nicht bereit", () => {
    epic("# E\n**Status:** freigegeben\n");
    expect(readinessProblems(dir, "EPIC-P1")).toHaveLength(2);
  });

  it("offenes „Menschliches Go“ und Planungsentwurf → nicht bereit (der Lauf hakt das nie selbst ab)", () => {
    epic("# E\n**Status:** Planungsentwurf\n\n- [ ] Menschliches Go zur Implementierung\n- [ ] **T1.1** a\n\n## Akzeptanzkriterien\n- a\n");
    const p = readinessProblems(dir, "EPIC-P1").join("|");
    expect(p).toContain("offene Freigabe");
    expect(p).toContain("Planungsentwurf");
  });

  it("genanntes ADR nicht akzeptiert → nicht bereit; akzeptiert → bereit", () => {
    epic("# E\n**Status:** wartet auf ADR-0146\n\n- [ ] **T1.1** a\n\n## Akzeptanzkriterien\n- a\n");
    writeFileSync(join(dir, "docs", "adr", "0146-x.md"), "# ADR\n\n**Status:** vorgeschlagen\n");
    expect(readinessProblems(dir, "EPIC-P1").join("|")).toContain("ADR-0146");
    writeFileSync(join(dir, "docs", "adr", "0146-x.md"), "# ADR\n\n**Status:** akzeptiert\n");
    expect(readinessProblems(dir, "EPIC-P1")).toEqual([]);
  });
});

describe("Behavior-Wächter: Tests werden nie schwächer", () => {
  const diff = (file: string, body: string[]) => [`--- a/${file}`, `+++ b/${file}`, "@@ -1,3 +1,3 @@", ...body].join("\n");

  it("gelöschte Testdatei blockt, eine verschobene nicht", () => {
    expect(testWeakening("", [ch("D", "apps/x/test/a.test.ts")])).toHaveLength(1);
    expect(testWeakening("", [ch("D", "apps/x/test/a.test.ts"), ch("A", "apps/x/src/features/a/a.test.ts")])).toEqual([]);
  });

  it("skip/todo und weniger Prüfzeilen blocken; gleich viele oder mehr nicht", () => {
    expect(testWeakening(diff("a.test.ts", ['+it.skip("x", () => {});']), [ch("M", "a.test.ts")])).toHaveLength(1);
    expect(testWeakening(diff("a.test.ts", ["-expect(a).toBe(1);", "-expect(b).toBe(2);", "+expect(a).toBe(1);"]), [ch("M", "a.test.ts")])[0]).toContain("1 Prüfzeile");
    expect(testWeakening(diff("a.test.ts", ["-expect(a).toBe(1);", "+expect(a).toBe(2);"]), [ch("M", "a.test.ts")])).toEqual([]);
    expect(testWeakening(diff("a.test.ts", ["+expect(a).toBe(1);", "+expect(b).toBe(1);"]), [ch("M", "a.test.ts")])).toEqual([]);
  });

  it("A6: weichere Matcher in einer geänderten expect-Zeile blocken", () => {
    const soft = (before: string, after: string) => testWeakening(diff("a.test.ts", [`-${before}`, `+${after}`]), [ch("M", "a.test.ts")]);
    for (const [before, after] of [
      ["expect(a).toBe(1);", "expect(a).not.toBe(2);"],
      ["expect(a).toBe('x');", "expect(a).toEqual(expect.stringContaining('x'));"],
      ["expect(a).toEqual({ x: 1 });", "expect(a).toEqual(expect.objectContaining({ x: 1 }));"],
      ["expect(n).toBe(26);", "expect(n).toBeGreaterThan(0);"],
      ["expect(a).toBe(1);", "expect(a).toBeDefined();"],
      ["expect(a).toBe(true);", "expect(a).toBeTruthy();"],
    ] as const) expect(soft(before, after), after).toHaveLength(1);
    expect(soft("expect(a).toBe(1);", "expect(a).toBe(2);")).toEqual([]);
    // Ein ganz neuer Test darf weiche Matcher nutzen: nur geänderte Prüfzeilen zählen.
    expect(testWeakening(diff("a.test.ts", ["+expect(a).toBeDefined();"]), [ch("M", "a.test.ts")])).toEqual([]);
  });

  it("A6: .only, skipIf, runIf, it.concurrent.skip und ctx.skip() zählen als Skip", () => {
    for (const line of ['+it.only("x", () => {});', '+it.skipIf(win)("x", () => {});', '+it.runIf(linux)("x", () => {});', '+it.concurrent.skip("x", () => {});', "+  ctx.skip();", '+describe.only("x", () => {});'])
      expect(testWeakening(diff("a.test.ts", [line]), [ch("M", "a.test.ts")]), line).toHaveLength(1);
  });

  it("A6: ein verschobener Test mit weniger expect-Zeilen blockt, ein gleichwertiger nicht", () => {
    const moved = (kept: number) => [
      "--- a/apps/x/test/a.test.ts", "+++ /dev/null", "@@ -1,2 +0,0 @@", "-expect(a).toBe(1);", "-expect(b).toBe(2);",
      "--- /dev/null", "+++ b/apps/x/src/features/a/a.test.ts", "@@ -0,0 +1,2 @@", ...["+expect(a).toBe(1);", "+expect(b).toBe(2);"].slice(0, kept),
    ].join("\n");
    const changes = [ch("D", "apps/x/test/a.test.ts"), ch("A", "apps/x/src/features/a/a.test.ts")];
    expect(testWeakening(moved(2), changes)).toEqual([]);
    expect(testWeakening(moved(1), changes)[0]).toContain("verschoben");
  });

  it("Produktcode zählt nicht; Ausnahme im Basis-Stand hebt die Meldung auf", () => {
    expect(testWeakening(diff("src/a.ts", ["-expect(a)", "+x"]), [ch("M", "src/a.ts")])).toEqual([]);
    const hits = ["M apps/x/test/a.test.ts (1 Prüfzeile(n) weniger)"];
    expect(testHitsAfterAllow(hits, "EPIC-X", { "EPIC-X": ["apps/x/test/a.test.ts"] })).toEqual([]);
    expect(testHitsAfterAllow(hits, "EPIC-Y", { "EPIC-X": ["apps/x/test/a.test.ts"] })).toEqual(hits);
  });

  it("eingefrorene Messartefakte sind Wächter-Dateien", () => {
    expect(guardViolations([ch("M", "scripts/eval/corpus.json"), ch("M", "scripts/eval/corpus.sha256")], "T", {})).toHaveLength(2);
  });
});

describe("A7: .ralph-gates.json führt alle prüfenden Skripte des Projekts", () => {
  const read = (rel: string) => JSON.parse(readFileSync(new URL(`../../../../${rel}`, import.meta.url), "utf8")) as Record<string, unknown>;
  // check:arch-baseline schreibt die Baseline neu und ist kein Check.
  const EXCLUDED = new Set(["check:arch-baseline"]);

  it("jedes check:* der package.json steht im Gate je Aufgabe (inkl. knip, shared-allowlist, epics, context, i18n)", () => {
    const scripts = Object.keys(read("package.json").scripts as Record<string, string>).filter((k) => k.startsWith("check:") && !EXCLUDED.has(k));
    const listed = new Set(((read(".ralph-gates.json").perTask as string[][]) ?? []).filter((g) => g[0] === "npm" && g[1] === "run").map((g) => g[2]));
    expect(scripts.filter((k) => !listed.has(k))).toEqual([]);
    for (const k of ["check:knip", "check:shared-allowlist", "check:epics", "check:context", "check:i18n"]) expect(listed.has(k), k).toBe(true);
    for (const k of ["test", "lint", "typecheck"]) expect(((read(".ralph-gates.json").perTask as string[][]).some((g) => g[0] === "npm" && (g[1] === k || (g[1] === "run" && g[2] === k)))), k).toBe(true);
  });
});
