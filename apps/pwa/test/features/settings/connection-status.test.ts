import { describe, expect, it } from "vitest";
import { endpointStatusText, vwStatusText } from "../../../src/features/settings/domain/connection-status.ts";

describe("settings connection-status (T101.26)", () => {
  const ago = (iso: string) => `ago(${iso})`;

  it("vwStatusText", () => {
    expect(vwStatusText(null, ago)).toEqual({ text: "noch nie gemeldet", ok: false });
    expect(vwStatusText("2026-01-01T00:00:00Z", ago).ok).toBe(true);
  });

  it("endpointStatusText", () => {
    expect(endpointStatusText(null, ago).ok).toBeNull();
    expect(endpointStatusText({ ok: true, httpStatus: 200, at: "t" }, ago).ok).toBe(true);
    expect(endpointStatusText({ ok: false, detail: "x", at: "t" }, ago).text).toContain("nicht erreichbar");
  });
});
