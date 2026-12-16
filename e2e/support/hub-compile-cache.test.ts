import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, vi } from "vitest";
import { TestHub } from "./hub.ts";

test("K7: Hub schreibt den Compile-Cache schon vor SIGKILL", async () => {
  const dir = mkdtempSync(join(tmpdir(), "av-k7-"));
  vi.stubEnv("TMPDIR", dir);
  vi.stubEnv("NODE_COMPILE_CACHE", undefined);
  vi.stubEnv("NODE_DISABLE_COMPILE_CACHE", undefined);
  let hub: TestHub | undefined;
  try {
    hub = await TestHub.start();
    const cache = join(dir, "node-compile-cache");
    expect(readdirSync(dir)).toContain("node-compile-cache");
    expect(readdirSync(cache, { recursive: true, withFileTypes: true }).some((entry) => entry.isFile())).toBe(true);
    await hub.restart("SIGKILL");
    expect((await hub.api("/api/ready")).status).toBe(200);
  } finally {
    vi.unstubAllEnvs();
    await hub?.stop();
    rmSync(dir, { recursive: true, force: true });
  }
}, 30_000);
