import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { HUB_VERSION } from "../../src/shared/hub-version.ts";

const rootVersion = (JSON.parse(readFileSync(new URL("../../../../package.json", import.meta.url), "utf8")) as { version: string }).version;
const source = (path: string): string => readFileSync(new URL(`../../src/${path}`, import.meta.url), "utf8");

describe("Hub-Version: eine Quelle (EPIC-P116 T116.2, AC-P116-3)", () => {
  it("entspricht dem Wurzel-package.json", () => {
    expect(HUB_VERSION).toBe(rootVersion);
  });
  it("keine der drei früheren Stellen führt noch eine eigene Zahl", () => {
    expect(source("features/system/presentation/system.routes.ts")).not.toMatch(/HUB_VERSION\s*=/);
    expect(source("features/fleet/presentation/fleet.routes.ts")).toMatch(/hubVersion: HUB_VERSION/);
    expect(source("features/knowledge/application/mcp-source.ts")).toMatch(/version: HUB_VERSION/);
    for (const f of ["features/fleet/presentation/fleet.routes.ts", "features/knowledge/application/mcp-source.ts"]) expect(source(f)).not.toMatch(/["']0\.1\.0["']/);
  });
});
