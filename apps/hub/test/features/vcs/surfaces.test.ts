import { mkdtemp, rm, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";
import { listVcsSurfaces } from "../../../../../packages/core/src/modules/vcs/surfaces.ts";

const execFileAsync = promisify(execFile);

async function gitInit(root: string, origin?: string): Promise<void> {
  await execFileAsync("git", ["-C", root, "init"]);
  await execFileAsync("git", ["-C", root, "config", "user.email", "test@example.com"]);
  await execFileAsync("git", ["-C", root, "config", "user.name", "Test"]);
  await writeFile(join(root, "README"), "x\n");
  await execFileAsync("git", ["-C", root, "add", "README"]);
  await execFileAsync("git", ["-C", root, "commit", "-m", "init"]);
  if (origin) await execFileAsync("git", ["-C", root, "remote", "add", "origin", origin]);
}

describe("listVcsSurfaces (ADR-0138)", () => {
  const dirs: string[] = [];
  afterEach(async () => {
    await Promise.all(dirs.splice(0).map((d) => rm(d, { recursive: true, force: true })));
  });

  async function tmp(): Promise<string> {
    const dir = await mkdtemp(join(tmpdir(), "av-vcs-"));
    dirs.push(dir);
    return dir;
  }

  it("liefert nichts außerhalb eines Git-Worktrees", async () => {
    const root = await tmp();
    await mkdir(root, { recursive: true });
    await expect(listVcsSurfaces({ root })).resolves.toEqual({ surfaces: [] });
  });

  it("zeigt git allein ohne Remote", async () => {
    const root = await tmp();
    await gitInit(root);
    const report = await listVcsSurfaces({ root });
    expect(report.surfaces.map((s) => s.id)).toEqual(["git"]);
  });

  it("erkennt GitHub + Entire am origin", async () => {
    const root = await tmp();
    await gitInit(root, "git@github.com:Acme/Demo.git");
    const report = await listVcsSurfaces({ root });
    expect(report.surfaces.map((s) => s.id)).toEqual(["git", "github", "entire"]);
    const gh = report.surfaces.find((s) => s.id === "github")!;
    expect(gh.open).toEqual({ mode: "external" });
    expect(gh.externalUrl).toBe("https://github.com/Acme/Demo");
    expect(report.surfaces.find((s) => s.id === "entire")!.open).toEqual({ mode: "session-tab", tab: "git" });
  });

  it("erkennt GitLab am Hostnamen und bei Forge-Link", async () => {
    const root = await tmp();
    await gitInit(root, "https://gitlab.example.com/team/app.git");
    const byHost = await listVcsSurfaces({ root });
    expect(byHost.surfaces.map((s) => s.id)).toEqual(["git", "gitlab"]);
    expect(byHost.surfaces.find((s) => s.id === "gitlab")!.open).toEqual({ mode: "session-tab", tab: "forge" });

    const plain = await tmp();
    await gitInit(plain, "https://git.example.com/team/app.git");
    const linked = await listVcsSurfaces({ root: plain, forgeLinked: true });
    expect(linked.surfaces.map((s) => s.id)).toEqual(["git", "gitlab"]);
  });
});
