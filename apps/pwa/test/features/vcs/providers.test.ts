import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import type { VcsSurface } from "@ancientvoid/contracts";
import { forgeHash, gitHash } from "../../../src/app/route.ts";

const locationState = { hash: "" };
const open = vi.fn();

vi.stubGlobal("location", {
  get hash() {
    return locationState.hash;
  },
  set hash(value: string) {
    locationState.hash = value;
  },
});
vi.stubGlobal("open", open);
vi.stubGlobal("window", { open });

const { openVcsSurface } = await import("../../../src/features/vcs/presentation/open-surface.ts");
const hashes = { forge: forgeHash, git: gitHash };

describe("openVcsSurface (ADR-0138 Hybrid)", () => {
  beforeEach(() => {
    locationState.hash = "";
    open.mockReset();
  });
  afterEach(() => {
    locationState.hash = "";
  });

  it("öffnet Session-Tabs über den Hash", () => {
    const git: VcsSurface = { id: "git", abbrev: "git", open: { mode: "session-tab", tab: "git" }, externalUrl: null };
    openVcsSurface(git, { id: "s1", hostId: null }, hashes);
    expect(locationState.hash).toBe("#/sessions/s1/git");

    const forge: VcsSurface = {
      id: "gitlab",
      abbrev: "gl",
      open: { mode: "session-tab", tab: "forge" },
      externalUrl: "https://gitlab.example/x",
    };
    openVcsSurface(forge, { id: "s2", hostId: "desk-remote" }, hashes);
    expect(locationState.hash).toBe("#/hosts/desk-remote/sessions/s2/forge");
    expect(open).not.toHaveBeenCalled();
  });

  it("öffnet externe URLs im neuen Fenster", () => {
    const gh: VcsSurface = {
      id: "github",
      abbrev: "gh",
      open: { mode: "external" },
      externalUrl: "https://github.com/Acme/Demo",
    };
    openVcsSurface(gh, { id: "s1" }, hashes);
    expect(open).toHaveBeenCalledWith("https://github.com/Acme/Demo", "_blank", "noopener,noreferrer");
  });
});
