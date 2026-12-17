import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readProjectArtifact, writeProjectArtifact } from "../../../src/features/skills/infrastructure/artifacts.ts";
import { scanProjectSkills } from "../../../src/features/skills/infrastructure/scan.ts";
import { resolveSkillChain } from "../../../src/features/skills/infrastructure/skill-chain.ts";

describe("Skills aus .claude/skills und .agents/skills (EPIC-P114 T114.7, AC-P114-2)", () => {
  let root: string;
  const put = async (dir: string, name: string, body: string) => {
    await mkdir(join(root, dir, "skills", name), { recursive: true });
    await writeFile(join(root, dir, "skills", name, "SKILL.md"), `---\nname: ${name}\ndescription: ${body}\n---\n${body}\n`);
  };
  const listed = async () => (await scanProjectSkills(root)).map((i) => `${i.name}:${i.description}`).sort();

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "p114-skill-dirs-"));
  });
  afterEach(() => rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));

  it("findet Skills, die nur unter .agents/skills liegen, und liefert ihren Text", async () => {
    await put(".agents", "nur-agents", "AGENTS");
    await put(".claude", "nur-claude", "CLAUDE");
    expect(await listed()).toEqual(["nur-agents:AGENTS", "nur-claude:CLAUDE"]);
    expect(await resolveSkillChain(root, "nur-agents")).toMatchObject({ names: ["nur-agents"], agentsOnly: true });
    expect((await resolveSkillChain(root, "nur-claude"))?.agentsOnly).toBeUndefined();
    expect((await readProjectArtifact(root, "skill", "nur-agents"))?.path).toBe(join(".agents", "skills", "nur-agents", "SKILL.md"));
  });

  it("zeigt ein verlinktes Verzeichnis nicht doppelt", async () => {
    await put(".claude", "eins", "CLAUDE");
    await mkdir(join(root, ".agents"));
    await symlink(join("..", ".claude", "skills"), join(root, ".agents", "skills"));
    expect(await listed()).toEqual(["eins:CLAUDE"]);
  });

  it("folgt einem einzeln verlinkten Skill und zeigt ihn einmal", async () => {
    await put(".agents", "eins", "AGENTS");
    await mkdir(join(root, ".claude", "skills"), { recursive: true });
    await symlink(join("..", "..", ".agents", "skills", "eins"), join(root, ".claude", "skills", "eins"));
    expect(await listed()).toEqual(["eins:AGENTS"]);
    expect((await resolveSkillChain(root, "eins"))?.agentsOnly).toBeUndefined();
  });

  it("bei gleichem Namen gilt .claude/skills; Anlegen überdeckt keinen vorhandenen Skill", async () => {
    await put(".claude", "eins", "CLAUDE");
    await put(".agents", "eins", "AGENTS");
    await put(".agents", "zwei", "AGENTS");
    expect(await listed()).toEqual(["eins:CLAUDE", "zwei:AGENTS"]);
    await expect(writeProjectArtifact(root, { kind: "skill", name: "zwei", draft: "x" })).rejects.toThrow("already exists");
  });
});
