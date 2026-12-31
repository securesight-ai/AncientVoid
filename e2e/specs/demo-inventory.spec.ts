import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";
import { BASE, installDemoServer, origin } from "../support/demo-server.ts";
import { GROUPS, runInventory } from "../support/inventory.ts";

const rows = readFileSync(new URL("../../docs/funktionsinventar.md", import.meta.url), "utf8")
  .split("\n").filter((line) => /\|\s*inventar\s*\|\s*$/.test(line));
const marked = rows.filter((line) => /· demo:(ok|nicht-verfügbar [^|\s][^|]*) \| inventar \|$/.test(line));
const ids = (lines: string[]) => lines.map((line) => line.split("|")[1]!.trim()).sort();

test("Jeder Inventarweg hat einen Demo-Nachweis", () => {
  expect(ids(marked)).toEqual(GROUPS.flatMap((group) => group.entries.map((entry) => entry.id)).sort());
});

test.describe("Demo-Inventar (P109) @desktop", () => {
  installDemoServer();
  const available = new Set(ids(marked.filter((line) => line.includes("· demo:ok |"))));
  for (const group of GROUPS) {
    test(group.title, async ({ page }, info) => {
      page.setDefaultTimeout(10_000);
      const entries = group.entries.filter((entry) => available.has(entry.id));
      expect(entries.length).toBeGreaterThan(0);
      await runInventory(page, info.project.name, entries, origin + BASE, {
        sessionId: "3985d6cd-f64f-4661-9471-ae9d38ad7a53",
        title: "Draft a migration plan for the config format",
        adapter: "dummy", answer: /dummy assistant #59/,
        pin: "Audit the dependency list for known CVEs",
        archive: "Sketch a REST endpoint for user profiles",
        other: "Refactor the login flow and add tests",
      });
    });
  }
});
