import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readStartupMetrics } from "../../../src/features/chat/infrastructure/startup-metrics.ts";

describe("gemessene Modellstartzeiten aus Installation-Logs", () => {
  it("misst Start bis Betriebsbereitschaft pro Modell und Engine", async () => {
    const dir = await mkdtemp(join(tmpdir(), "av-startups-"));
    const file = join(dir, "switch.log");
    await writeFile(file, [
      "2026-12-28 10:00:00 Port 8080 frei",
      "2026-12-28 10:02:30 OK: q4pide (q4pide) antwortet auf 8080",
      "pi-Vorgabe: alt -> paiton/q4pide",
      "2026-12-28 11:00:00 Port 8080 frei",
      "2026-12-28 11:02:00 OK: q4pide (q4pide) antwortet auf 8080",
      "pi-sync paiton/q4pide: passt",
      "2026-12-28 12:00:00 Port 8080 frei",
      "2026-12-28 12:05:00 OK: muse15 (muse-glimmer-1-5) antwortet auf 8080",
      "pi-Vorgabe: alt -> museglimmer/muse-glimmer-1-5",
    ].join("\n"));
    const result = readStartupMetrics([{
      id: "llm-switch",
      adapter: "pi",
      path: file,
      start: "Port 8080 frei",
      ready: "OK: (.*) \\((.*)\\) antwortet",
      model: "(?:pi-Vorgabe: .* -> (.*)|pi-sync ([^:]+):)",
    }]);
    expect(result.errors).toEqual([]);
    expect(result.groups).toEqual([
      { adapter: "pi", engine: "q4pide", model: "paiton/q4pide", turns: 2, medianMs: 120_000, lastAt: expect.any(Number) },
      { adapter: "pi", engine: "muse15", model: "museglimmer/muse-glimmer-1-5", turns: 1, medianMs: 300_000, lastAt: expect.any(Number) },
    ]);
  });

  it("verwirft einen Messwert, wenn die Startmarke viel zu weit zurueckliegt", async () => {
    const dir = await mkdtemp(join(tmpdir(), "av-startups-"));
    const file = join(dir, "switch.log");
    await writeFile(file, "2026-01-01 10:00:00 Port 8080 frei\n2026-01-02 10:02:30 OK: q4pide (q4pide) antwortet\npi-Vorgabe: alt -> paiton/q4pide\n");
    expect(readStartupMetrics([{ id: "alt", adapter: "pi", path: file, start: "Port 8080 frei", ready: "OK: (.*) \\((.*)\\)", maxAgeHours: 1 }]).groups).toEqual([]);
  });
});
