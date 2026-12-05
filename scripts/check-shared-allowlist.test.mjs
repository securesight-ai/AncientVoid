/**
 * EPIC-P101 T101.9 — check:shared-allowlist.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const REPO = dirname(dirname(fileURLToPath(import.meta.url)));
import {
  checkSharedAllowlist,
  entriesFingerprint,
  findAgentProtectedPathViolations,
  hasAgentTrailer,
  normalizeAdrId,
  parseAdrStatus,
  parseAllowlist,
  validateEntriesAgainstAdrs,
} from "./check-shared-allowlist.mjs";

const dirs = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function tempRoot() {
  const root = mkdtempSync(join(tmpdir(), "shared-allowlist-"));
  dirs.push(root);
  return root;
}

/** @param {string} root @param {string[]} args */
function git(root, args) {
  return execFileSync("git", ["-C", root, ...args], { encoding: "utf8" }).trim();
}

/**
 * Tiny repo with main + feature commit.
 * @param {{ allowlistAfter?: object, sharedAdd?: boolean, agentTrailer?: boolean }} opts
 */
function repoWithProtectedChange(opts = {}) {
  const root = tempRoot();
  git(root, ["init", "-b", "main"]);
  git(root, ["config", "user.email", "t@example.com"]);
  git(root, ["config", "user.name", "Test"]);
  writeFileSync(join(root, ".shared-allowlist.json"), JSON.stringify({ entries: [] }));
  mkdirSync(join(root, "apps", "pwa", "src", "shared", "logging"), { recursive: true });
  writeFileSync(join(root, "apps", "pwa", "src", "shared", "logging", "a.ts"), "export {}\n");
  git(root, ["add", "."]);
  git(root, ["commit", "-m", "base"]);
  const base = git(root, ["rev-parse", "HEAD"]);

  if (opts.allowlistAfter) {
    writeFileSync(
      join(root, ".shared-allowlist.json"),
      JSON.stringify(opts.allowlistAfter, null, 2) + "\n",
    );
  }
  if (opts.sharedAdd) {
    writeFileSync(
      join(root, "apps", "pwa", "src", "shared", "logging", "neu.ts"),
      "export const x = 1;\n",
    );
  }
  git(root, ["add", "."]);
  const msg = opts.agentTrailer
    ? "change\n\nCo-authored-by: Cursor <cursoragent@cursor.com>\n"
    : "change by human\n";
  git(root, ["commit", "-m", msg]);
  return { root, base };
}

describe("hasAgentTrailer", () => {
  it("erkennt Claude/Cursor/Composer-Trailer", () => {
    expect(hasAgentTrailer("msg\n\nCo-Authored-By: Claude <noreply@anthropic.com>\n")).toBe(true);
    expect(hasAgentTrailer("msg\n\nCo-authored-by: Cursor <cursoragent@cursor.com>\n")).toBe(true);
    expect(hasAgentTrailer("msg\n\nCo-Authored-By: Composer <noreply@cursor.com>\n")).toBe(true);
    expect(hasAgentTrailer("msg\n\nSigned-off-by: Jane Doe <jane@example.com>\n")).toBe(false);
    expect(hasAgentTrailer("plain commit\n")).toBe(false);
  });
});

describe("normalizeAdrId / parseAdrStatus", () => {
  it("normalisiert ADR-Ids", () => {
    expect(normalizeAdrId("0146")).toBe("0146");
    expect(normalizeAdrId("ADR-146")).toBe("0146");
    expect(normalizeAdrId("docs/adr/0146-feature.md")).toBe("0146");
    expect(normalizeAdrId("")).toBe(null);
  });

  it("akzeptiert nur akzeptiert/angenommen/Accepted", () => {
    expect(parseAdrStatus("**Status:** akzeptiert (2026-12-03)").accepted).toBe(true);
    expect(parseAdrStatus("**Status:** angenommen · **Betrifft:** x").accepted).toBe(true);
    expect(parseAdrStatus("**Status:** Accepted (EPIC)").accepted).toBe(true);
    expect(parseAdrStatus("**Status:** vorgeschlagen (Entwurf)").accepted).toBe(false);
    expect(parseAdrStatus("**Status:** abgelehnt").accepted).toBe(false);
  });
});

describe("parseAllowlist", () => {
  it("leere entries OK", () => {
    expect(parseAllowlist({ entries: [] })).toEqual([]);
  });

  it("verlangt adr je Eintrag", () => {
    expect(() => parseAllowlist({ entries: [{ path: "logging" }] })).toThrow(/missing adr/);
  });

  it("lehnt reine String-Einträge ab", () => {
    expect(() => parseAllowlist(["logging"])).toThrow(/ADR required/);
  });

  it("normalisiert shared/-Prefix", () => {
    const e = parseAllowlist({
      entries: [{ path: "shared/logging/", adr: "0146" }],
    });
    expect(e).toEqual([{ path: "logging", adr: "0146" }]);
  });

  it("Fingerprint ist reihenfolgeunabhängig", () => {
    const a = parseAllowlist({
      entries: [
        { path: "ui", adr: "0146" },
        { path: "logging", adr: "0146" },
      ],
    });
    const b = parseAllowlist({
      entries: [
        { path: "logging", adr: "ADR-0146" },
        { path: "ui", adr: "0146" },
      ],
    });
    expect(entriesFingerprint(a)).toBe(entriesFingerprint(b));
  });
});

describe("validateEntriesAgainstAdrs", () => {
  it("ROT wenn ADR fehlt oder nicht akzeptiert", () => {
    const root = tempRoot();
    mkdirSync(join(root, "docs", "adr"), { recursive: true });
    writeFileSync(
      join(root, "docs", "adr", "0146-feature.md"),
      "# ADR\n\n**Status:** vorgeschlagen\n",
    );
    writeFileSync(
      join(root, "docs", "adr", "0129-dark.md"),
      "# ADR\n\n**Status:** akzeptiert (Nutzerauftrag)\n",
    );

    const bad = validateEntriesAgainstAdrs(root, [
      { path: "logging", adr: "0146" },
      { path: "ghost", adr: "9999" },
    ]);
    expect(bad.some((p) => /logging/.test(p) && /not accepted/.test(p))).toBe(true);
    expect(bad.some((p) => /ghost/.test(p) && /missing/.test(p))).toBe(true);

    const good = validateEntriesAgainstAdrs(root, [{ path: "logging", adr: "0129" }]);
    expect(good).toEqual([]);
  });
});

describe("findAgentProtectedPathViolations", () => {
  it("ROT: Agent ändert Allowlist-Einträge", () => {
    const { root, base } = repoWithProtectedChange({
      allowlistAfter: { entries: [{ path: "logging", adr: "0146" }] },
      agentTrailer: true,
    });
    const problems = findAgentProtectedPathViolations({ root, base });
    expect(problems.some((p) => /allowlist/.test(p))).toBe(true);
  });

  it("OK: Mensch ändert Allowlist-Einträge", () => {
    const { root, base } = repoWithProtectedChange({
      allowlistAfter: { entries: [{ path: "logging", adr: "0146" }] },
      agentTrailer: false,
    });
    expect(findAgentProtectedPathViolations({ root, base })).toEqual([]);
  });

  it("ROT: Agent legt neue Datei unter shared/ an", () => {
    const { root, base } = repoWithProtectedChange({
      sharedAdd: true,
      agentTrailer: true,
    });
    const problems = findAgentProtectedPathViolations({ root, base });
    expect(problems.some((p) => /shared\//.test(p))).toBe(true);
  });

  it("OK: Agent ändert unrelated Datei", () => {
    const root = tempRoot();
    git(root, ["init", "-b", "main"]);
    git(root, ["config", "user.email", "t@example.com"]);
    git(root, ["config", "user.name", "Test"]);
    writeFileSync(join(root, ".shared-allowlist.json"), JSON.stringify({ entries: [] }));
    writeFileSync(join(root, "readme.txt"), "a\n");
    git(root, ["add", "."]);
    git(root, ["commit", "-m", "base"]);
    const base = git(root, ["rev-parse", "HEAD"]);
    writeFileSync(join(root, "readme.txt"), "b\n");
    git(root, ["add", "."]);
    git(root, [
      "commit",
      "-m",
      "docs\n\nCo-authored-by: Cursor <cursoragent@cursor.com>\n",
    ]);
    expect(findAgentProtectedPathViolations({ root, base })).toEqual([]);
  });

  it("OK: Agent führt leere Allowlist-Datei ein (keine Einträge)", () => {
    const root = tempRoot();
    git(root, ["init", "-b", "main"]);
    git(root, ["config", "user.email", "t@example.com"]);
    git(root, ["config", "user.name", "Test"]);
    writeFileSync(join(root, "readme.txt"), "a\n");
    git(root, ["add", "."]);
    git(root, ["commit", "-m", "base"]);
    const base = git(root, ["rev-parse", "HEAD"]);
    writeFileSync(join(root, ".shared-allowlist.json"), JSON.stringify({ entries: [] }) + "\n");
    git(root, ["add", "."]);
    git(root, [
      "commit",
      "-m",
      "scaffold\n\nCo-authored-by: Cursor <cursoragent@cursor.com>\n",
    ]);
    expect(findAgentProtectedPathViolations({ root, base })).toEqual([]);
  });
});

describe("checkSharedAllowlist", () => {
  it("akzeptiert eine leere Allowlist", () => {
    const root = tempRoot();
    writeFileSync(join(root, ".shared-allowlist.json"), JSON.stringify({ entries: [] }));
    expect(checkSharedAllowlist({ root })).toMatchObject({ ok: true, entryCount: 0 });
  });

  it("prüft alle Einträge der tatsächlichen Repo-Allowlist", () => {
    const source = readFileSync(join(REPO, ".shared-allowlist.json"), "utf8");
    const result = checkSharedAllowlist({ root: REPO });
    expect(result.problems).toEqual([]);
    expect(result.ok).toBe(true);
    expect(result.entryCount).toBe(parseAllowlist(source).length);
  });
});
