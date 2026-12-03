import { describe, expect, it } from "vitest";
import { filterNotes } from "../../../src/features/vault/domain/filter-notes.ts";
import { formatBytes } from "../../../src/features/vault/domain/format-bytes.ts";

describe("vault domain (T101.15)", () => {
  it("formatBytes uses KiB/MiB thresholds", () => {
    expect(formatBytes(500)).toBe("500 B");
    expect(formatBytes(2048)).toBe("2.0 KiB");
    expect(formatBytes(2 * 1024 * 1024)).toBe("2.0 MiB");
  });

  it("filterNotes matches path and basename", () => {
    const files = [{ path: "notes/alpha.md" }, { path: "beta.md" }, { path: "notes/gamma.txt" }];
    expect(filterNotes(files, "alpha")).toEqual([{ path: "notes/alpha.md" }]);
    expect(filterNotes(files, "BETA")).toEqual([{ path: "beta.md" }]);
    expect(filterNotes(files, "  ")).toEqual(files);
  });
});
