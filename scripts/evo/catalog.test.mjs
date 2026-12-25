import { execFileSync } from "node:child_process";
import { fileURLToPath, URL } from "node:url";
import { expect, test } from "vitest";
import { ids, models } from "./catalog.mjs";
import pi from "./pi.mjs";

test("Pi und OpenCode bieten dieselben startbaren Textmodelle an", () => {
  const script = fileURLToPath(new URL("./opencode.mjs", import.meta.url));
  const oc = JSON.parse(
    execFileSync(process.execPath, [script], { encoding: "utf8" }),
  ).provider["av-evo"];
  let provider;
  pi({
    registerProvider: (name, value) => {
      expect(name).toBe("av-evo");
      provider = value;
    },
  });
  expect(ids).toContain("muse-glimmer-1.5-30b-uncensored");
  expect(ids).toContain("inkling-2-mini");
  expect(ids).toContain("nemochonk-nano-95b-a7b");
  // Ohne spezielle Engine fällt Ministral aus dem Katalog (Beschluss 23.12.2026).
  expect(ids).not.toContain("ministral-3-14b");
  expect(ids).toEqual([...models.keys()]);
  expect(Object.keys(oc.models)).toEqual(ids);
  expect(provider.models.map((m) => m.id)).toEqual(ids);
  expect(new Set([...models.values()].map((m) => m.port)).size).toBe(
    ids.length,
  );
  // Gemma elastisch (BUG-0470): Der feste Pool fordert den Zustand für den
  // vollen Kontext der Modellkarte auf einmal an (59 GiB) und scheitert immer.
  expect(models.get("gemma-4-12b").args).toEqual(["--pool_backing=elastic"]);
  for (const { id, contextWindow, maxTokens } of provider.models) {
    const model = models.get(id);
    expect(model.seconds).toBeGreaterThan(0);
    expect(model.engine).toBe("loom");
    expect(model.dir).toMatch(/^\/srv\/android\/ancientvoid-gen\/loom\/[a-z0-9]+$/);
    expect(model.servedId).toBeTruthy();
    expect(["off", "low"]).toContain(model.think);
    expect(Array.isArray(model.args)).toBe(true);
    expect(model.limit).toBeLessThanOrEqual(54);
    expect(model.label).toBeTruthy();
    expect(oc.models[id].limit).toEqual({
      context: model.context,
      output: maxTokens,
    });
    expect(contextWindow).toBe(model.context);
  }
});
