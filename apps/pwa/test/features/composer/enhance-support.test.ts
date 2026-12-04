import { describe, expect, it } from "vitest";
import { isEnhanceSupported, recommendationPrefix } from "../../../src/features/composer/domain/enhance-support.ts";

describe("composer enhance-support (T101.26)", () => {
  it("hub flag wins over id fallback", () => {
    expect(isEnhanceSupported("dummy", true)).toBe(true);
    expect(isEnhanceSupported("claude", false)).toBe(false);
    expect(isEnhanceSupported("claude")).toBe(true);
    expect(isEnhanceSupported("dummy")).toBe(false);
  });

  it("recommendation prefixes", () => {
    expect(recommendationPrefix("skill", "foo")).toBe("/foo\n\n");
    expect(recommendationPrefix("agent", "bar")).toBe("Agent: bar\n\n");
    expect(recommendationPrefix("workflow", "wf")).toBe("Workflow: wf\n\n");
  });
});
