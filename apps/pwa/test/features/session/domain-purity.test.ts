import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const domainDir = fileURLToPath(new URL("../../../src/features/session/domain/", import.meta.url));

async function collectTs(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const name of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, name.name);
    if (name.isDirectory()) out.push(...(await collectTs(path)));
    else if (name.name.endsWith(".ts")) out.push(path);
  }
  return out;
}

describe("T101.23 session domain purity", () => {
  it("domain/ importiert nur contracts und domain desselben Features", async () => {
    const files = await collectTs(domainDir);
    expect(files.length).toBeGreaterThan(0);
    const allowed = /from\s+["'](@ancientvoid\/contracts|\.[^"']+)["']/;
    for (const file of files) {
      const src = await readFile(file, "utf8");
      expect(src, file).not.toMatch(/from\s+["']node:/);
      expect(src, file).not.toMatch(/localStorage|sessionStorage|fetch\(|preact/);
      expect(src, file).not.toMatch(/from\s+["'][^"']*shared\//);
      for (const line of src.split("\n")) {
        if (!/\bfrom\s+["']/.test(line)) continue;
        expect(line, `${file}: ${line}`).toMatch(allowed);
      }
    }
  });
});
