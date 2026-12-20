import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { HUB_VERSION } from "../../src/composition/hub-version.ts";

const rootVersion = (JSON.parse(readFileSync(new URL("../../../../package.json", import.meta.url), "utf8")) as { version: string }).version;
const source = (path: string): string => readFileSync(new URL(`../../src/${path}`, import.meta.url), "utf8");

describe("Hub-Version: eine Quelle (EPIC-P116 T116.2, AC-P116-3)", () => {
  it("entspricht dem Wurzel-package.json", () => {
    expect(HUB_VERSION).toBe(rootVersion);
  });
  it("die Routen bekommen die Version gereicht und führen keine eigene Zahl", () => {
    for (const f of ["features/system/presentation/system.routes.ts", "features/fleet/presentation/fleet.routes.ts"]) expect(source(f)).not.toMatch(/["']\d+\.\d+\.\d+["']/);
    expect(source("composition/app-routes-core.ts")).toMatch(/hubVersion: HUB_VERSION/);
    expect(source("composition/app-routes-features.ts")).toMatch(/hubVersion: HUB_VERSION/);
  });
});
