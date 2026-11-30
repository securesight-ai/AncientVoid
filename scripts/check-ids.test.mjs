import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { checkIds } from "./check-ids.mjs";

const dirs = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function tree(files) {
  const root = mkdtempSync(join(tmpdir(), "check-ids-"));
  dirs.push(root);
  mkdirSync(join(root, "bugs"));
  mkdirSync(join(root, "epics"));
  for (const [name, content] of Object.entries({ "bugs/README.md": "", "epics/README.md": "", ...files })) writeFileSync(join(root, name), content);
  return root;
}

const bug = (n, slug, id = `BUG-${n}`) =>
  [`---`, `id: ${id}`, `slug: ${slug}`, `---`, ``, `# BUG-${n}`].join("\n") + "\n";
const row = (n, slug, text = `BUG-${n}`) => `| [${text}](bug-${n}-${slug}.md) | Titel | done | S1 | core | — |\n`;
const epic = (n) => `# EPIC-P${n}\n\n**Status:** offen\n`;

function rules(result) {
  return result.findings.map((f) => `${f.path}: ${f.rule}`);
}

describe("checkIds", () => {
  it("eindeutige IDs mit Index sind befundfrei", () => {
    const root = tree({
      "bugs/README.md": `# Bugs\n\n| ID | Titel |\n|---|---|\n${row("0001", "alpha")}${row("0002", "beta")}`,
      "bugs/bug-0001-alpha.md": bug("0001", "alpha"),
      "bugs/bug-0002-beta.md": bug("0002", "beta"),
      "bugs/template.md": "---\nid: BUG-NNNN\n",
      "epics/README.md": `| [EPIC-P1-a.md](EPIC-P1-a.md) |\n| EPIC-P2-b.md |\n`,
      "epics/EPIC-P1-a.md": epic("1"),
      "epics/EPIC-P2-b.md": epic("2"),
    });
    const result = checkIds({ root });
    expect(result.findings).toEqual([]);
    expect(result.counts).toEqual({ bugs: 2, epics: 2 });
  });

  it("BUG_DUP — zwei Dateien mit derselben Nummer", () => {
    const root = tree({
      "bugs/README.md": row("0001", "alpha") + row("0001", "beta"),
      "bugs/bug-0001-alpha.md": bug("0001", "alpha"),
      "bugs/bug-0001-beta.md": bug("0001", "beta"),
    });
    const result = checkIds({ root });
    expect(rules(result)).toContain("bugs/bug-0001-alpha.md: BUG_DUP");
    expect(rules(result)).toContain("bugs/bug-0001-beta.md: BUG_DUP");
  });

  it("BUG_ID — Frontmatter-id fehlt", () => {
    const root = tree({
      "bugs/README.md": row("0001", "alpha"),
      "bugs/bug-0001-alpha.md": `# BUG-0001\n\nKein Frontmatter.\n`,
    });
    expect(rules(checkIds({ root }))).toEqual(["bugs/bug-0001-alpha.md: BUG_ID"]);
  });

  it("BUG_ID — id weicht vom Dateinamen ab", () => {
    const root = tree({
      "bugs/README.md": row("0001", "alpha"),
      "bugs/bug-0001-alpha.md": bug("0001", "alpha", "BUG-0002"),
    });
    expect(rules(checkIds({ root }))).toEqual(["bugs/bug-0001-alpha.md: BUG_ID"]);
  });

  it("BUG_INDEX — keine Indexzeile", () => {
    const root = tree({
      "bugs/README.md": "",
      "bugs/bug-0001-alpha.md": bug("0001", "alpha"),
    });
    expect(rules(checkIds({ root }))).toEqual(["bugs/bug-0001-alpha.md: BUG_INDEX"]);
  });

  it("BUG_INDEX — zwei Indexzeilen", () => {
    const root = tree({
      "bugs/README.md": row("0001", "alpha") + row("0001", "alpha"),
      "bugs/bug-0001-alpha.md": bug("0001", "alpha"),
    });
    expect(rules(checkIds({ root }))).toEqual(["bugs/bug-0001-alpha.md: BUG_INDEX"]);
  });

  it("BUG_INDEX — Indexzeile zeigt auf eine fehlende Datei", () => {
    const root = tree({
      "bugs/README.md": row("0001", "alpha") + row("0002", "ghost"),
      "bugs/bug-0001-alpha.md": bug("0001", "alpha"),
    });
    expect(rules(checkIds({ root }))).toEqual(["bugs/README.md: BUG_INDEX"]);
    expect(checkIds({ root }).findings[0].detail).toContain("bug-0002-ghost.md");
  });

  it("BUG_INDEX — sichtbarer ID-Text passt nicht zur verlinkten Datei", () => {
    const root = tree({
      "bugs/README.md": row("0001", "alpha", "BUG-0009"),
      "bugs/bug-0001-alpha.md": bug("0001", "alpha"),
    });
    expect(rules(checkIds({ root }))).toEqual(["bugs/README.md: BUG_INDEX"]);
    expect(checkIds({ root }).findings[0].detail).toContain("BUG-0009");
  });

  it("EPIC_DUP — zwei Dateien mit derselben P-Nummer", () => {
    const root = tree({
      "epics/README.md": "EPIC-P1-a.md\nEPIC-P1-b.md\n",
      "epics/EPIC-P1-a.md": epic("1"),
      "epics/EPIC-P1-b.md": epic("1"),
    });
    const r = rules(checkIds({ root }));
    expect(r).toContain("epics/EPIC-P1-a.md: EPIC_DUP");
    expect(r).toContain("epics/EPIC-P1-b.md: EPIC_DUP");
  });

  it("EPIC_DUP — P4.5 und P45 sind verschiedene IDs", () => {
    const root = tree({
      "epics/README.md": "EPIC-P4.5-a.md\nEPIC-P45-b.md\n",
      "epics/EPIC-P4.5-a.md": epic("4.5"),
      "epics/EPIC-P45-b.md": epic("45"),
    });
    expect(checkIds({ root }).findings).toEqual([]);
  });

  it("EPIC_README — Epic fehlt in der README", () => {
    const root = tree({
      "epics/README.md": "EPIC-P1-a.md\n",
      "epics/EPIC-P1-a.md": epic("1"),
      "epics/EPIC-P2-b.md": epic("2"),
    });
    expect(rules(checkIds({ root }))).toEqual(["epics/EPIC-P2-b.md: EPIC_README"]);
  });
});
