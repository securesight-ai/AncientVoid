import { describe, expect, it } from "vitest";
import { openWorkspaceContent, wireVaultFrame } from "../../src/features/vault/frame.ts";
import { openWorkspaceContent as openCodeContent, wireCodeFrame } from "../../src/features/code/frame.ts";

describe("P101 T101.11 feature frames", () => {
  it("vault frame openContent is injectable", () => {
    const seen: unknown[] = [];
    wireVaultFrame({
      openContent: (ref) => {
        seen.push(ref);
        return true;
      },
      openPopout: async () => "opened",
    });
    expect(openWorkspaceContent({ sessionId: "", content: { kind: "search" } })).toBe(true);
    expect(seen).toEqual([{ sessionId: "", content: { kind: "search" } }]);
  });

  it("code frame openContent is injectable", () => {
    wireCodeFrame({
      openContent: () => false,
    });
    expect(openCodeContent({ sessionId: "s1", content: { kind: "session", tab: "code" } })).toBe(false);
  });
});
