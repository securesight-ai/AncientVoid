import { describe, expect, it, vi } from "vitest";
import { createLogger } from "../../src/_p101_extract/logging/logger.ts";

describe("shared/logging (P101 T101.10)", () => {
  it("reicht warn an console.warn weiter", () => {
    const spy = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const log = createLogger("test");
    log.warn("hello", { a: 1 });
    expect(spy).toHaveBeenCalledWith("test hello", { a: 1 });
    spy.mockRestore();
  });

  it("child setzt scope-Prefix", () => {
    const spy = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    createLogger("ancientvoid").child({ scope: "tail" }).warn("server", { message: "x" });
    expect(spy.mock.calls[0]?.[0]).toBe("[tail] server");
    spy.mockRestore();
  });
});
