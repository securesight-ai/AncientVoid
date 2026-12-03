import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { CLAUDE_PLUGIN_DIRS_ENV, PSTACK_BLOCKED_PLAYBOOKS, PSTACK_PROFILE, PSTACK_REVISION, PSTACK_VERSION, materializePstack, parseProfile, pluginEnv, pstackFingerprint, pstackPromptBlock, withPluginDir } from "../src/pstack.ts";
import { DarkWorld } from "./support/dark-world.ts";

const fixture = new URL("./support/pstack-fixture", import.meta.url).pathname;

describe("pstack Pin und Ladeweg (ADR-0129 §7 / T91.5)", () => {
  it("Fingerprint bindet Version und Revision", () => {
    expect(pstackFingerprint()).toBe(`pstack@${PSTACK_VERSION}+${PSTACK_REVISION}`);
    expect(PSTACK_VERSION).toBe("0.15.49");
    expect(PSTACK_REVISION).toMatch(/^[0-9a-f]{40}$/);
    expect([...PSTACK_BLOCKED_PLAYBOOKS]).toEqual(["autopilot-full", "autopilot-stack", "shipping", "babysit", "autonomous-run"]);
  });

  it("parseProfile: none/leer ist aus, Unbekanntes fail loud", () => {
    expect(parseProfile(undefined)).toBeNull();
    expect(parseProfile("none")).toBeNull();
    expect(parseProfile(PSTACK_PROFILE)).toBe(PSTACK_PROFILE);
    expect(() => parseProfile("autopilot")).toThrow(/Profil/);
  });

  it("hängt --plugin-dir nur an claude, Env immer", () => {
    expect(withPluginDir(["claude", "-p", "hi"], "/run/pstack")).toEqual(["claude", "--plugin-dir", "/run/pstack", "-p", "hi"]);
    expect(withPluginDir(["node", "agent.js", "hi"], "/run/pstack")).toEqual(["node", "agent.js", "hi"]);
    expect(pluginEnv("/run/pstack")).toEqual({ [CLAUDE_PLUGIN_DIRS_ENV]: "/run/pstack" });
  });

  it("materialize kopiert in dest, lässt die Quelle und einen Cursor-Baum laut weg", () => {
    const dest = mkdtempSync(join(tmpdir(), "av-pstack-"));
    try {
      const ready = materializePstack(fixture, join(dest, "pstack"));
      expect(ready).toMatchObject({ fingerprint: pstackFingerprint() });
      if ("error" in ready) throw new Error(ready.error);
      expect(readFileSync(join(ready.dest, ".claude-plugin", "plugin.json"), "utf8")).toContain("0.15.49");
      expect(readFileSync(join(ready.dest, ".pstack-revision"), "utf8").trim()).toBe(PSTACK_REVISION);
      expect(existsSync(join(fixture, ".pstack-revision"))).toBe(false);
      const cursor = mkdtempSync(join(tmpdir(), "av-cursor-pstack-"));
      mkdirSync(join(cursor, ".cursor-plugin"));
      writeFileSync(join(cursor, ".cursor-plugin", "plugin.json"), JSON.stringify({ name: "pstack", version: PSTACK_VERSION }));
      expect(materializePstack(cursor, join(dest, "cursor"))).toMatchObject({ error: expect.stringContaining("Claude-Code-Harness") });
      rmSync(cursor, { recursive: true, force: true });
    } finally {
      rmSync(dest, { recursive: true, force: true });
    }
  });

  it("Prompt nennt poteto-mode und die Sperrliste", () => {
    const block = pstackPromptBlock("/run/pstack");
    expect(block).toContain("poteto-mode");
    for (const name of PSTACK_BLOCKED_PLAYBOOKS) expect(block).toContain(name);
    expect(block).toContain("~/.claude/");
  });
});

describe("AC-P91-5: pstack gekapselt", () => {
  let world: DarkWorld;
  beforeEach(() => {
    world = new DarkWorld();
  });
  afterEach(() => rmSync(world.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));

  const pluginInRun = () => join(world.dir, ".ralph", "dark", "dark-session", "pstack", ".claude-plugin", "plugin.json");

  it("Profil steht im Start-Formular, Vorgabe ist none", () => {
    const profile = world.connector().capabilities().options.find((o) => o.key === "profile");
    expect(profile).toMatchObject({ kind: "select" });
    expect(profile?.choices?.[0]).toMatchObject({ value: "none" });
    expect(profile?.choices?.some((c) => c.value === PSTACK_PROFILE)).toBe(true);
  });

  it("Plugin liegt im Loop-Run, nicht im Repo-Root und nicht in .claude/skills; Fingerprint im Lauf", async () => {
    world.pstackDir = fixture;
    const run = await world.start({ options: { profile: PSTACK_PROFILE } });
    expect(await run.end()).toMatchObject({ status: "merged" });
    expect(existsSync(pluginInRun())).toBe(true);
    expect(existsSync(join(world.dir, "pstack"))).toBe(false);
    expect(existsSync(join(world.dir, ".claude", "skills"))).toBe(false);
    expect(run.payloads("loop.info")[0]).toMatchObject({ mode: "dark", profile: PSTACK_PROFILE, fingerprint: pstackFingerprint() });
    expect(run.cursors.at(-1)!.dark).toMatchObject({ profile: PSTACK_PROFILE, fingerprint: pstackFingerprint() });
    expect(world.agentEnvs.some((env) => env[CLAUDE_PLUGIN_DIRS_ENV]?.endsWith(`${join("dark", "dark-session", "pstack")}`))).toBe(true);
    expect(world.prompts.some((p) => p.includes("poteto-mode") && PSTACK_BLOCKED_PLAYBOOKS.every((name) => p.includes(name)))).toBe(true);
  });

  it("fehlt das Plugin, endet der erste Zug mit loop.broken", async () => {
    const run = await world.start({ options: { profile: PSTACK_PROFILE } });
    expect(await run.end()).toMatchObject({ status: "blocked", gate: "verify" });
    expect(run.payloads("loop.broken")[0]).toMatchObject({ profile: PSTACK_PROFILE });
    expect(String(run.payloads("loop.broken")[0]!.reason)).toMatch(/pstack-Plugin fehlt/);
    expect(world.agentRuns()).toBe("");
    expect(existsSync(join(world.dir, ".claude", "skills"))).toBe(false);
    expect(existsSync(pluginInRun())).toBe(false);
  });

  it("goal-gate lädt kein pstack", async () => {
    world.pstackDir = fixture;
    await expect(world.start({ mode: "goal-gate", options: { profile: PSTACK_PROFILE } })).rejects.toThrow(/nur in der Betriebsart dark/);
    expect(existsSync(join(world.dir, ".ralph", "dark"))).toBe(false);
    expect(existsSync(join(world.dir, ".claude"))).toBe(false);
  });
});
