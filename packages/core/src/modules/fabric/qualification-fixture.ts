import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

/**
 * EPIC-P96 T96.12: Reale lokale Git-Repos + npm-freie Package-Build/Test-Fixtures.
 * Kein Remote-Push/Merge, kein LLM — echte Commits → echte SHAs, echte Verify-Kommandos.
 */

const GIT_ENV = {
  ...process.env,
  GIT_AUTHOR_NAME: "qual-e2e",
  GIT_AUTHOR_EMAIL: "qual-e2e@local",
  GIT_COMMITTER_NAME: "qual-e2e",
  GIT_COMMITTER_EMAIL: "qual-e2e@local",
};

export type QualificationFixtureMode = "feature" | "bugfix" | "greenfield" | "brownfield";

export interface CreateQualificationFixtureInput {
  root: string;
  packageCount: number;
  mode: QualificationFixtureMode;
  seed: number;
  label?: string;
}

export interface PackageVerifyResult {
  packageIndex: number;
  buildOk: boolean;
  testOk: boolean;
  ok: boolean;
  detail: string;
}

export interface CompletePackageResult {
  sha: string;
  verify: PackageVerifyResult;
}

export interface IntegrateFixtureResult {
  sha: string;
  verifyOk: boolean;
  failedPackages: number[];
}

/** Synthetische padStart-SHAs aus dem alten Fixture-Pfad (Review-Blocker). */
export function isSyntheticGitSha(sha: string): boolean {
  return /^0{16}/.test(sha);
}

export function contentDigest(payload: string): string {
  return `sha256:${createHash("sha256").update(payload).digest("hex")}`;
}

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", ["-C", cwd, ...args], {
    encoding: "utf8",
    env: GIT_ENV,
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function pkgDir(root: string, i: number): string {
  return join(root, "packages", `pkg${i}`);
}

function writePkg(root: string, i: number, valueExpr: string, expected: number): void {
  const dir = pkgDir(root, i);
  mkdirSync(join(dir, "src"), { recursive: true });
  mkdirSync(join(dir, "scripts"), { recursive: true });
  writeFileSync(
    join(dir, "package.json"),
    `${JSON.stringify(
      {
        name: `@qual/pkg${i}`,
        private: true,
        type: "module",
        scripts: {
          build: "node ./scripts/build.mjs",
          test: "node ./scripts/test.mjs",
        },
      },
      null,
      2,
    )}\n`,
  );
  writeFileSync(join(dir, "src", "index.mjs"), `export function value() {\n  return ${valueExpr};\n}\n`);
  writeFileSync(join(dir, "src", "expected.txt"), `${expected}\n`);
  writeFileSync(
    join(dir, "scripts", "build.mjs"),
    `import { value } from "../src/index.mjs";\n` +
      `const v = value();\n` +
      `if (typeof v !== "number" || Number.isNaN(v)) {\n` +
      `  console.error("build: value() must be a number");\n` +
      `  process.exit(1);\n` +
      `}\n`,
  );
  writeFileSync(
    join(dir, "scripts", "test.mjs"),
    `import { readFileSync } from "node:fs";\n` +
      `import { fileURLToPath } from "node:url";\n` +
      `import { dirname, join } from "node:path";\n` +
      `import { value } from "../src/index.mjs";\n` +
      `const root = dirname(fileURLToPath(import.meta.url));\n` +
      `const expected = Number(readFileSync(join(root, "../src/expected.txt"), "utf8").trim());\n` +
      `if (value() !== expected) {\n` +
      `  console.error("test: value()=" + value() + " expected=" + expected);\n` +
      `  process.exit(1);\n` +
      `}\n`,
  );
}

function runNode(cwd: string, scriptRel: string): { ok: boolean; detail: string } {
  try {
    execFileSync(process.execPath, [scriptRel], {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    return { ok: true, detail: "ok" };
  } catch (err: unknown) {
    const e = err as { stderr?: string; message?: string };
    return { ok: false, detail: (e.stderr ?? e.message ?? "fail").toString().slice(0, 200) };
  }
}

/**
 * Legt ein echtes Git-Repo mit N Paketen an und committed den Base-Stand.
 * Greenfield/Feature starten mit kaputtem Verify; Bugfix mit fachlich rotem Test;
 * Brownfield mit bereits grünen Bestandspaketen + einem offenen Blatt.
 */
export class QualificationWorkspace {
  readonly root: string;
  readonly packageCount: number;
  readonly mode: QualificationFixtureMode;
  readonly seed: number;
  readonly baseSha: string;

  private constructor(input: {
    root: string;
    packageCount: number;
    mode: QualificationFixtureMode;
    seed: number;
    baseSha: string;
  }) {
    this.root = input.root;
    this.packageCount = input.packageCount;
    this.mode = input.mode;
    this.seed = input.seed;
    this.baseSha = input.baseSha;
  }

  static create(input: CreateQualificationFixtureInput): QualificationWorkspace {
    const n = Math.max(1, Math.min(8, input.packageCount));
    mkdirSync(input.root, { recursive: true });
    git(input.root, "init", "-q", "-b", "main");
    writeFileSync(
      join(input.root, "README.md"),
      `# Qual fixture ${input.label ?? input.mode}\nseed=${input.seed}\n`,
    );
    writeFileSync(
      join(input.root, "package.json"),
      `${JSON.stringify({ name: "qual-fixture", private: true, workspaces: ["packages/*"] }, null, 2)}\n`,
    );

    for (let i = 1; i <= n; i++) {
      const expected = input.seed * 10 + i;
      if (input.mode === "bugfix") {
        // Base: expected korrekt, Implementierung falsch → Test rot (AC-P96-6 Baseline).
        writePkg(input.root, i, String(expected + 1), expected);
      } else if (input.mode === "brownfield" && i < n) {
        // Bestandspakete bereits grün; letztes Blatt offen.
        writePkg(input.root, i, String(expected), expected);
      } else if (input.mode === "feature" || input.mode === "greenfield" || input.mode === "brownfield") {
        // Noch nicht implementiert → Build/Test rot.
        writePkg(input.root, i, "null", expected);
      } else {
        writePkg(input.root, i, "null", expected);
      }
    }

    git(input.root, "add", ".");
    git(input.root, "commit", "-q", "-m", `qual base (${input.mode}, ${n} pkgs)`);
    const baseSha = git(input.root, "rev-parse", "HEAD");
    if (isSyntheticGitSha(baseSha)) {
      throw new Error(`Unerwartete synthetische Base-SHA: ${baseSha}`);
    }
    return new QualificationWorkspace({
      root: input.root,
      packageCount: n,
      mode: input.mode,
      seed: input.seed,
      baseSha,
    });
  }

  head(): string {
    return git(this.root, "rev-parse", "HEAD");
  }

  verifyPackage(packageIndex: number): PackageVerifyResult {
    const dir = pkgDir(this.root, packageIndex);
    if (!existsSync(join(dir, "package.json"))) {
      return {
        packageIndex,
        buildOk: false,
        testOk: false,
        ok: false,
        detail: "package missing",
      };
    }
    const build = runNode(dir, "./scripts/build.mjs");
    const test = runNode(dir, "./scripts/test.mjs");
    return {
      packageIndex,
      buildOk: build.ok,
      testOk: test.ok,
      ok: build.ok && test.ok,
      detail: build.ok && test.ok ? "build+test ok" : `build:${build.detail}; test:${test.detail}`,
    };
  }

  verifyAll(): { ok: boolean; results: PackageVerifyResult[]; failedPackages: number[] } {
    const results: PackageVerifyResult[] = [];
    for (let i = 1; i <= this.packageCount; i++) results.push(this.verifyPackage(i));
    const failedPackages = results.filter((r) => !r.ok).map((r) => r.packageIndex);
    return { ok: failedPackages.length === 0, results, failedPackages };
  }

  /** Schreibt die korrekte Implementierung, verifiziert Build+Test, committed. */
  completePackage(packageIndex: number, message: string): CompletePackageResult {
    const dir = pkgDir(this.root, packageIndex);
    const expected = Number(readFileSync(join(dir, "src", "expected.txt"), "utf8").trim());
    writeFileSync(join(dir, "src", "index.mjs"), `export function value() {\n  return ${expected};\n}\n`);
    // Touch-Marker: auch bereits-grüne Brownfield-Pakete bekommen einen Worker-Commit.
    writeFileSync(join(dir, ".qual-touched"), `${message}\n${new Date().toISOString()}\n`);
    const verify = this.verifyPackage(packageIndex);
    if (!verify.ok) {
      throw new Error(`Package pkg${packageIndex} Verify nach Implementierung rot: ${verify.detail}`);
    }
    git(this.root, "add", `packages/pkg${packageIndex}`);
    git(this.root, "commit", "-q", "-m", message);
    const sha = this.head();
    if (isSyntheticGitSha(sha)) throw new Error(`Synthetische Candidate-SHA: ${sha}`);
    return { sha, verify };
  }

  /** Integrations-Commit nachdem alle Pakete grün sind (AC-P96-1 Build/E2E am Kandidaten). Idempotent. */
  integrate(message: string): IntegrateFixtureResult {
    const marker = join(this.root, "INTEGRATION.md");
    const check = this.verifyAll();
    if (existsSync(marker)) {
      const sha = this.head();
      if (isSyntheticGitSha(sha)) throw new Error(`Synthetische Final-SHA: ${sha}`);
      return { sha, verifyOk: check.ok, failedPackages: check.failedPackages };
    }
    writeFileSync(
      marker,
      `# Integration\npackages=${this.packageCount}\nverifyOk=${check.ok}\nfailed=${check.failedPackages.join(",") || "none"}\n`,
    );
    git(this.root, "add", "INTEGRATION.md");
    git(this.root, "commit", "-q", "-m", message);
    const sha = this.head();
    if (isSyntheticGitSha(sha)) throw new Error(`Synthetische Final-SHA: ${sha}`);
    return { sha, verifyOk: check.ok, failedPackages: check.failedPackages };
  }
}
