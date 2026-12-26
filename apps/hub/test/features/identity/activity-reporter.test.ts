import { describe, expect, it } from "vitest";
import { HubDatabase } from "../../../src/composition/db.ts";
import { createActivityReporter } from "../../../src/features/identity/application/activity-reporter.ts";
import { TokenService } from "../../../src/features/identity/infrastructure/tokens.ts";

describe("Zugang für Arbeits-Meldungen je Session (ADR-0164)", () => {
  it("gilt über Züge hinweg: derselbe Zugang, solange er nicht widerrufen ist — je Session einer", () => {
    const db = new HubDatabase(":memory:");
    const tokens = new TokenService(db);
    const zugang = createActivityReporter(tokens);
    const erster = zugang("s1");

    expect(zugang("s1")).toBe(erster);
    expect(zugang("s2")).not.toBe(erster);
    expect(tokens.list().filter((t) => t.label === "reporter:s1")).toHaveLength(1);
    expect(tokens.list().filter((t) => t.label === "reporter:s2")).toHaveLength(1);
    db.close();
  });

  it("nach einem Widerruf kommt beim nächsten Start ein neuer", () => {
    const db = new HubDatabase(":memory:");
    const tokens = new TokenService(db);
    const zugang = createActivityReporter(tokens);
    const erster = zugang("s1");

    tokens.revoke("reporter:s1");
    expect(tokens.verify(erster)).toBe(false);
    const zweiter = zugang("s1");
    expect(zweiter).not.toBe(erster);
    expect(tokens.verify(zweiter)).toBe(true);
    db.close();
  });
});
