import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { projectGit } from "./project-git.ts";

/** Liest ein Repo von seinem Arbeitsverzeichnis aus — ohne den GIT_DIR-Zeiger aus process.env. */
const imVerzeichnis = (dir: string, ...args: string[]): string =>
  execFileSync("git", args, { cwd: dir, encoding: "utf8", env: { ...process.env, GIT_DIR: undefined }, stdio: ["ignore", "pipe", "ignore"] }).trim();

/**
 * BUG-0360: Ein `GIT_DIR` in der Umgebung lenkt jeden Git-Befehl auf das dort genannte Repo.
 * So schrieb makeProject die Test-Identität in die .git/config des echten Repos. Diese Befehle
 * sind die aus makeProject — mit gesetztem GIT_DIR dürfen sie nur das Projekt treffen.
 */
describe("Git für Wegwerf-Projekte des E2E-Hubs (BUG-0360)", () => {
  let root: string;
  let fremd: string;
  let projekt: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "ancientvoid-project-git-"));
    fremd = join(root, "fremd");
    projekt = join(root, "projekt");
    mkdirSync(fremd);
    mkdirSync(projekt);
    execFileSync("git", ["init", "-q", "-b", "main"], { cwd: fremd, stdio: "ignore" });
    execFileSync("git", ["config", "--local", "user.name", "t"], { cwd: fremd, stdio: "ignore" });
    execFileSync("git", ["config", "--local", "user.email", "t@t"], { cwd: fremd, stdio: "ignore" });
    execFileSync("git", ["commit", "-q", "--allow-empty", "-m", "start"], { cwd: fremd, stdio: "ignore" });
    process.env.GIT_DIR = join(fremd, ".git");
  });

  afterEach(() => {
    delete process.env.GIT_DIR;
    rmSync(root, { recursive: true, force: true });
  });

  it("init, config und commit landen im Projekt — das Repo aus GIT_DIR bleibt unverändert", () => {
    const config = join(fremd, ".git", "config");
    const configVorher = readFileSync(config, "utf8");
    const kopfVorher = imVerzeichnis(fremd, "rev-parse", "HEAD");

    writeFileSync(join(projekt, "README.md"), "# Alpha\n");
    projectGit(projekt, "init", "-q", "-b", "main");
    projectGit(projekt, "config", "--local", "user.email", "e2e@ancientvoid.local");
    projectGit(projekt, "config", "--local", "user.name", "e2e");
    projectGit(projekt, "add", "-A");
    projectGit(projekt, "commit", "-q", "-m", "init");

    // Das genannte Repo hat weder Konfiguration noch Historie verändert.
    expect(readFileSync(config, "utf8")).toBe(configVorher);
    expect(imVerzeichnis(fremd, "rev-parse", "HEAD")).toBe(kopfVorher);
    expect(imVerzeichnis(fremd, "ls-tree", "-r", "--name-only", "HEAD")).toBe("");
    // Das Projekt ist sein eigenes Repo, mit der Test-Identität.
    expect(imVerzeichnis(projekt, "log", "-1", "--format=%an <%ae> %s")).toBe("e2e <e2e@ancientvoid.local> init");
    expect(imVerzeichnis(projekt, "ls-tree", "-r", "--name-only", "HEAD")).toBe("README.md");
  });
});
