import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defaultSystemIo, deploymentIdentity } from "../../../src/features/system/index.ts";

it("keeps the loaded revision distinct from a newer checkout and browser build", () => {
  const root = mkdtempSync(join(tmpdir(), "av-deployment-"));
  const git = (...args: string[]) => execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  try {
    git("init", "-q");
    const commit = (text: string) => {
      writeFileSync(join(root, "source"), text);
      git("add", "source");
      git("-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-qm", text);
      return git("rev-parse", "HEAD");
    };
    const first = commit("first");
    const pwa = join(root, "dist");
    mkdirSync(pwa);
    writeFileSync(join(pwa, "version.json"), JSON.stringify({ sha: first, dirty: false, builtAt: new Date().toISOString() }));
    const running = deploymentIdentity(root, pwa, defaultSystemIo());
    expect(running()).toMatchObject({ runtimeSha: first, checkoutSha: first, pwaSha: first, consistent: true });
    const second = commit("second");
    const oldRuntime = deploymentIdentity(root, pwa, defaultSystemIo());
    expect(oldRuntime()).toMatchObject({ runtimeSha: second, checkoutSha: second, pwaSha: first, consistent: false });
    writeFileSync(join(pwa, "version.json"), JSON.stringify({ sha: second, dirty: false }));
    expect(running().runtimeSha).toBe(first);
    expect(deploymentIdentity(root, pwa, defaultSystemIo())()).toMatchObject({ runtimeSha: second, pwaSha: second, consistent: true });
  } finally { rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
});

describe("missing deployment metadata", () => {
  it("never presents an unknown build as current", () => {
    const root = mkdtempSync(join(tmpdir(), "av-version-missing-"));
    try { expect(deploymentIdentity(root, root, defaultSystemIo())()).toMatchObject({ runtimeSha: null, checkoutSha: null, pwaSha: null, consistent: null }); }
    finally { rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
  });
});

it("zwei Identitäten lesen Revision und Uhr über ihr eigenes I/O (T112.124)", () => {
  const make = (sha: string, now: () => number) => deploymentIdentity("/repo", undefined, { ...defaultSystemIo(), execGit: (_cwd, args) => (args[0] === "status" ? "" : sha), now });
  const one = make("a".repeat(40), () => 1);
  const two = make("b".repeat(40), () => 1);
  expect(one().runtimeSha).toBe("a".repeat(40));
  expect(two().runtimeSha).toBe("b".repeat(40));
  expect(one().runtimeSha).toBe("a".repeat(40));
});

describe("Release-Paket ohne .git (EPIC-P116)", () => {
  it("nimmt Stand und Sauberkeit aus release.json und belegt Übereinstimmung mit der PWA", () => {
    const root = mkdtempSync(join(tmpdir(), "av-paket-"));
    const sha = "c".repeat(40);
    try {
      mkdirSync(join(root, "dist"));
      writeFileSync(join(root, "release.json"), JSON.stringify({ sha, dirty: false }));
      writeFileSync(join(root, "dist", "version.json"), JSON.stringify({ sha, dirty: false, builtAt: "2026-12-22T00:00:00.000Z" }));
      expect(deploymentIdentity(root, join(root, "dist"), defaultSystemIo())()).toMatchObject({ runtimeSha: sha, checkoutSha: sha, pwaSha: sha, consistent: true });
    } finally { rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
  });
  it("ein ungültiges release.json bleibt unbekannt, nie „aktuell“", () => {
    const root = mkdtempSync(join(tmpdir(), "av-paket-"));
    try {
      writeFileSync(join(root, "release.json"), JSON.stringify({ sha: "nope" }));
      expect(deploymentIdentity(root, undefined, defaultSystemIo())()).toMatchObject({ runtimeSha: null, consistent: null });
    } finally { rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
  });
});
