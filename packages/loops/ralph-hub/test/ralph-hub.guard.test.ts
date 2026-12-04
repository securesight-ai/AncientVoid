import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { guardViolations, parseAllow, readinessProblems } from "../src/guard.ts";

const ch = (status: string, path: string) => ({ status, path });

describe("Wächter-Dateien (REPAIR-5-Lücke: ein Lauf lockert nicht, was ihn prüft)", () => {
  it("Prüfskripte, Allowlist, Regeln, Review-Code und CODEOWNERS sind geschützt", () => {
    const paths = ["scripts/check-shared-allowlist.mjs", "scripts/check-arch.test.mjs", ".shared-allowlist.json", ".dependency-cruiser.cjs", "eslint.config.mjs", ".github/CODEOWNERS", "CODEOWNERS", "packages/loops/ralph-hub/src/index.ts", "packages/core/src/modules/dark-factory/ledger.ts"];
    expect(guardViolations(paths.map((p) => ch("M", p)), "EPIC-P101", {})).toHaveLength(paths.length);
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

  it("Ausnahmen gelten nur je Ziel und nur, wenn der Basis-Stand sie nennt", () => {
    const allow = parseAllow(JSON.stringify({ "EPIC-P101": ["scripts/check-arch*"] }));
    expect(guardViolations([ch("M", "scripts/check-arch.mjs")], "EPIC-P101", allow)).toEqual([]);
    expect(guardViolations([ch("M", "scripts/check-arch.mjs")], "EPIC-P96", allow)).toHaveLength(1);
    expect(guardViolations([ch("M", "scripts/check-shared-allowlist.mjs")], "EPIC-P101", allow)).toHaveLength(1);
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
