import { describe, expect, it, vi } from "vitest";
import { createConsoleLogger, createJsonLogger, redactFields } from "../../src/shared/logging/index.ts";

describe("shared/logging (EPIC-P106 M5)", () => {
  it("schreibt eine JSON-Zeile je Stufe, mit den Feldern des Kinds und ohne Geheimnisse", () => {
    const lines: string[] = [];
    const logger = createJsonLogger({ write: (line) => lines.push(line), fields: { service: "hub" } }).child({ sessionId: "s1" });
    logger.error("boom", { authorization: "Bearer secret-token", adapter: "dummy" });
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0]!)).toMatchObject({ level: "error", msg: "boom", service: "hub", sessionId: "s1", adapter: "dummy", authorization: "[redacted]" });
    expect(lines[0]).not.toContain("secret-token");
  });

  it("redactFields schwärzt jeden Schlüssel der Roteliste, auch in verschachtelten Feldern", () => {
    const out = redactFields({ token: "plain-token", apiKey: "k", nested: { authorization: "Bearer nested-secret" }, safe: "visible" }) as Record<string, unknown>;
    expect(out.token).toBe("[redacted]");
    expect(out.apiKey).toBe("[redacted]");
    expect(out.safe).toBe("visible");
    expect((out.nested as { authorization: string }).authorization).toBe("[redacted]");
    expect(JSON.stringify(out)).not.toMatch(/plain-token|nested-secret/);
  });

  it("createConsoleLogger trägt das Präfix und der Kind den Adapter", () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    createConsoleLogger("hub").child({ adapter: "pi" }).info("gestartet");
    createConsoleLogger("hub").info("bereit", { n: 1 });
    expect(log.mock.calls[0]).toEqual(["[adapter:pi] gestartet", ""]);
    expect(log.mock.calls[1]).toEqual(["hub bereit", { n: 1 }]);
    log.mockRestore();
  });
});
