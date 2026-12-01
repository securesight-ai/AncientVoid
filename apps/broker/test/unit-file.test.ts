import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

describe("service unit (EPIC-P97, BUG-0326)", () => {
  it("keeps the allowed account's way to the socket when systemd re-applies the directory mode", async () => {
    const unit = await readFile(join(import.meta.dirname, "../install/ancientvoid-broker.service"), "utf8");
    const mode = Number.parseInt(/^RuntimeDirectoryMode=([0-7]+)$/m.exec(unit)![1]!, 8);
    expect(unit).toContain("setfacl -m u:@UID@:x");
    // The group bits are the access list's mask: without x the entry has no effect.
    expect(mode & 0o010).toBe(0o010);
    expect(mode & 0o007).toBe(0);
  });
});
