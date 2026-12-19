import { test, expect } from "vitest";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { readConfig } from "../src/config.ts";
import { enroll, missing } from "../src/enrollment.ts";

test("mobile enrollment only fills a missing, predefined secret once", async () => {
  const dir = await mkdtemp(join(tmpdir(), "av-enroll-"));
  try {
    await mkdir(join(dir, "mobile"));
    await writeFile(join(dir, "rules.json"), JSON.stringify({ http: { demo: {
      port: 17654, upstream: "https://example.org", secret: "DEMO_KEY", header: "authorization", value: "Bearer {secret}",
    } } }));
    await writeFile(join(dir, "secrets.env"), "");
    expect(await missing(dir)).toEqual(["DEMO_KEY"]);
    await expect(enroll(dir, "../foreign", "fixture")).rejects.toThrow();
    await expect(enroll(dir, "DEMO_KEY", "a\nB=2")).rejects.toThrow();
    const results = await Promise.allSettled(["first","second"].map(value => enroll(dir,"DEMO_KEY",value)));
    expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
    expect(["first","second"]).toContain((await readConfig(dir)).secrets.get("DEMO_KEY"));
    expect(await missing(dir)).toEqual([]);
    await expect(enroll(dir,"DEMO_KEY","replacement")).rejects.toThrow();
    await writeFile(join(dir,"secrets.env"),"DEMO_KEY=admin");
    expect((await readConfig(dir)).secrets.get("DEMO_KEY")).toBe("admin");
  } finally { await rm(dir, { recursive: true, force: true }); }
});
