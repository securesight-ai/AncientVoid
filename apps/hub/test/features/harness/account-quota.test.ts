import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { createAccountQuota, readDeepseek, readZai } from "../../../src/features/harness/application/account-quota.ts";

const fixture = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), "utf8")) as unknown;
/** Zeitpunkt der Captures. */
const NOW = Date.parse("2026-12-28T23:32:29.000Z");
const zai = { id: "glm", kind: "zai" as const, label: "GLM", url: "http://127.0.0.1:1" };

describe("EPIC-P95 T95.2/T95.4: Anbieterkonten", () => {
  it("liest aus dem Z.ai-Capture das 5-h-Fenster und die Werkzeugaufrufe des Monats", () => {
    const reading = readZai(fixture("zai-quota-limit"), NOW);
    expect(reading.error).toBeNull();
    expect(reading.windows).toEqual([
      { id: "tools_month", utilization: 0, resetsAt: "2027-01-07T15:02:30.998Z" },
      { id: "five_hour", utilization: 0.06, resetsAt: "2026-12-29T02:51:16.859Z" },
    ]);
  });

  it("zeigt kein Fenster, dessen Neustart außerhalb der Fensterlänge liegt, und nennt den Grund", () => {
    const later = readZai(fixture("zai-quota-limit"), NOW - 6 * 3_600_000);
    expect(later.windows.map((w) => w.id)).toEqual(["tools_month"]);
    expect(later.error).toContain("unglaubwürdig");
    expect(() => readZai({ success: false }, NOW)).toThrow("ohne Kontingentliste");
  });

  it("liest das DeepSeek-Guthaben und erfindet bei fremder Antwort nichts", () => {
    expect(readDeepseek(fixture("deepseek-balance"))).toMatchObject({ balances: [{ currency: "USD", total: "10.00" }], available: true, windows: [] });
    expect(() => readDeepseek({})).toThrow("ohne Guthaben");
  });

  it("fragt höchstens alle fünf Minuten und behält bei Ausfall den letzten Stand mit altem Zeitpunkt", async () => {
    let now = NOW;
    const fetch = vi.fn(async () => fixture("zai-quota-limit"));
    const quota = createAccountQuota([zai], fetch, () => now);
    const [first] = await quota.list();
    now += 4 * 60_000;
    await quota.list();
    expect(fetch).toHaveBeenCalledExactlyOnceWith(zai, "/api/monitor/usage/quota/limit");
    now += 2 * 60_000;
    fetch.mockRejectedValueOnce(new Error("Anbieter nicht erreichbar"));
    const [failed] = await quota.list();
    expect(failed).toMatchObject({ error: "Anbieter nicht erreichbar", observedAt: first!.observedAt });
    expect(failed!.windows).toEqual(first!.windows);
  });
});
