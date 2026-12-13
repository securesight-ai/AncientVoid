import { afterEach, describe, expect, it, vi } from "vitest";
import type { VcsSurface } from "@ancientvoid/contracts";
import { openVcsSurface } from "../../../src/features/vcs/presentation/open-surface.ts";

const surface = (partial: Partial<VcsSurface> & Pick<VcsSurface, "id" | "open">): VcsSurface => ({
  abbrev: "G",
  externalUrl: null,
  ...partial,
});

describe("openVcsSurface", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("setzt den Forge- bzw. Git-Hash für session-tab", () => {
    const loc = { hash: "" };
    vi.stubGlobal("location", loc);
    const hashes = {
      forge: vi.fn(() => "#/sessions/s1/forge"),
      git: vi.fn(() => "#/sessions/s1/git"),
    };
    openVcsSurface(
      surface({ id: "gitlab", open: { mode: "session-tab", tab: "forge" } }),
      { id: "s1" },
      hashes,
    );
    expect(hashes.forge).toHaveBeenCalledWith("s1", null);
    expect(loc.hash).toBe("#/sessions/s1/forge");

    openVcsSurface(
      surface({ id: "git", open: { mode: "session-tab", tab: "git" } }),
      { id: "s1" },
      hashes,
    );
    expect(hashes.git).toHaveBeenCalledWith("s1", null);
    expect(loc.hash).toBe("#/sessions/s1/git");
  });

  it("öffnet externe URLs in einem neuen Fenster", () => {
    const open = vi.fn();
    vi.stubGlobal("window", { open });
    openVcsSurface(
      surface({
        id: "github",
        open: { mode: "external" },
        externalUrl: "https://github.com/example",
      }),
      { id: "s1" },
      { forge: () => "", git: () => "" },
    );
    expect(open).toHaveBeenCalledWith("https://github.com/example", "_blank", "noopener,noreferrer");
  });
});
