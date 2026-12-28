import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { chmod, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sudoersFor, sudoersLine } from "../src/sudoers.ts";

const uid = process.getuid!();
let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "p97-sudoers-"));
  for (const [name, mode] of [["fest", 0o755], ["offen", 0o777]] as const) {
    await writeFile(join(dir, name), "#!/bin/sh\n");
    await chmod(join(dir, name), mode);
  }
  await symlink("/bin/sh", join(dir, "harmlos"));
});
afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

const rule = (...command: string[]) => ({ command, allowExec: false });

describe("sudo rules (EPIC-P97 AC-P97-9, ADR-0139)", () => {
  it("writes one fixed command per rule", () => {
    expect(sudoersLine("agent", rule("/usr/bin/systemctl", "restart", "a.service"))).toBe("agent ALL=(root) NOPASSWD:NOEXEC: /usr/bin/systemctl restart a.service");
    expect(sudoersLine("agent", rule("/usr/bin/id"))).toBe('agent ALL=(root) NOPASSWD:NOEXEC: /usr/bin/id ""');
    expect(sudoersLine("agent", { command: ["/x", "--a=b:c"], allowExec: true })).toBe("agent ALL=(root) NOPASSWD:EXEC: /x --a\\=b\\:c");
  });

  it("leaves out programs and files someone else could change", async () => {
    const rules = new Map([
      ["gut", rule(join(dir, "fest"))],
      ["offen", rule(join(dir, "offen"))],
      ["verweis", rule(join(dir, "harmlos"))],
      ["datei", rule(join(dir, "fest"), `--config=${join(dir, "offen")}`)],
      ["fehlt", rule(join(dir, "nichts"))],
    ]);
    const { text, problems } = await sudoersFor("agent", rules, uid);
    expect(text.split("\n").filter((line) => line.startsWith("agent"))).toEqual([sudoersLine("agent", rules.get("gut")!)]);
    expect(problems).toHaveLength(4);
    expect(problems.join("\n")).toMatch(/sudo\.offen: .*änderbar[\s\S]*sudo\.verweis: .*Root-Rechte[\s\S]*sudo\.datei: .*änderbar[\s\S]*sudo\.fehlt: .*gibt es nicht/);
    // As on a real install, only root counts as owner.
    expect(uid === 0 || (await sudoersFor("agent", rules)).text).toBe("");
  });

  it("refuses an account name sudoers would read differently", async () => {
    expect((await sudoersFor("a b", new Map(), uid)).text).toBe("");
    expect((await sudoersFor("a b", new Map(), uid)).problems).toHaveLength(1);
  });

  it("a root-owned device node is not 'changeable' by its bits: a disk is root:disk 0660, and smartctl on it is a fixed command (EPIC-P110 T110.21)", async () => {
    // `/dev/null` is a character device `root:root 0666` on every Linux and macOS — the first SMART rule on a
    // real host was refused as "änderbar" for this bit alone, while nothing about the file could be swapped.
    const smart = rule("/usr/bin/true", "/dev/null");
    const { text, problems } = await sudoersFor("agent", new Map([["smart", smart]]), uid);
    expect(problems).toEqual([]);
    expect(text).toContain(sudoersLine("agent", smart));
    // An ordinary file with the same bits stays out.
    const offen = rule(join(dir, "fest"), join(dir, "offen"));
    expect((await sudoersFor("agent", new Map([["datei", offen]]), uid)).problems.join("\n")).toMatch(/sudo\.datei: .*änderbar/);
  });

  it.skipIf(!existsSync("/usr/bin/visudo"))("is accepted by visudo", async () => {
    const { text } = await sudoersFor("agent", new Map([["a", rule(join(dir, "fest"), "x=y", "a:b", "100%", "@1")], ["b", rule(join(dir, "fest"))]]), uid);
    await writeFile(join(dir, "sudoers"), text);
    const check = spawnSync("/usr/bin/visudo", ["-cf", join(dir, "sudoers")], { encoding: "utf8" });
    expect(check.stderr + check.stdout).toContain("parsed OK");
  });
});
