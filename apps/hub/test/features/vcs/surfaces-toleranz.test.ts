import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";
import { listVcsSurfaces } from "../../../src/composition/vcs.ts";

const execFileAsync = promisify(execFile);

/**
 * EPIC-P106 T106.7: die zwei Verhaltensregeln von ADR-0138, die surfaces.test.ts nicht
 * trifft — die vollständige Reihenfolge der Flächen und die Fehler-Toleranz beim Deuten
 * des Origins. Beide Fälle liefen vor dem Umzug gegen core/modules/vcs grün.
 */
describe("listVcsSurfaces: Reihenfolge und Fehler-Toleranz (ADR-0138)", () => {
  const dirs: string[] = [];
  afterEach(async () => {
    await Promise.all(dirs.splice(0).map((d) => rm(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })));
  });

  async function gitRepo(origin?: string): Promise<string> {
    const root = await mkdtemp(join(tmpdir(), "av-vcs-toleranz-"));
    dirs.push(root);
    await execFileAsync("git", ["-C", root, "init"]);
    await execFileAsync("git", ["-C", root, "config", "user.email", "test@example.com"]);
    await execFileAsync("git", ["-C", root, "config", "user.name", "Test"]);
    await writeFile(join(root, "README"), "x\n");
    await execFileAsync("git", ["-C", root, "add", "README"]);
    await execFileAsync("git", ["-C", root, "commit", "-m", "init"]);
    if (origin) await execFileAsync("git", ["-C", root, "remote", "add", "origin", origin]);
    return root;
  }

  it("stellt bei Forge-Link auf einem GitHub-Origin alle Flächen bereit: git, gitlab, github, entire", async () => {
    const root = await gitRepo("git@github.com:Acme/Demo.git");
    const report = await listVcsSurfaces({ root, forgeLinked: true });
    expect(report.surfaces.map((s) => s.id)).toEqual(["git", "gitlab", "github", "entire"]);
    expect(report.surfaces.map((s) => s.externalUrl)).toEqual([
      null,
      "https://github.com/Acme/Demo",
      "https://github.com/Acme/Demo",
      "https://github.com/Acme/Demo",
    ]);
  });

  it("schluckt einen Origin, den parseRemoteUrl nicht deuten kann: ohne Host nur git, mit Forge-Link gitlab ohne Web-URL", async () => {
    const root = await gitRepo("not-a-url");
    expect((await listVcsSurfaces({ root })).surfaces.map((s) => s.id)).toEqual(["git"]);
    const linked = await listVcsSurfaces({ root, forgeLinked: true });
    expect(linked.surfaces.map((s) => s.id)).toEqual(["git", "gitlab"]);
    expect(linked.surfaces[1]!.externalUrl).toBeNull();
  });
});
