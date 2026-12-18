import { describe, expect, it } from "vitest";
import { defaultTeamIo } from "../../../src/features/team/index.ts";
import { teamEventHash } from "../../../src/features/team/application/envelope.ts";
import { teamInviteHash } from "../../../src/features/team/application/pairing.ts";

/** T112.124: I/O ist Parameter — zwei Instanzen mit verschiedenem I/O beeinflussen sich nicht. */
describe("team: I/O als Parameter (T112.124)", () => {
  const a = { ...defaultTeamIo(), sha256Hex: () => "aaaa" };
  const b = { ...defaultTeamIo(), sha256Hex: () => "bbbb" };

  it("teamEventHash nutzt genau das übergebene I/O", () => {
    expect(teamEventHash(a, new Uint8Array([1]))).toBe("aaaa");
    expect(teamEventHash(b, new Uint8Array([1]))).toBe("bbbb");
    expect(teamEventHash(a, new Uint8Array([1]))).toBe("aaaa");
  });

  it("teamInviteHash nutzt genau das übergebene I/O", () => {
    expect(teamInviteHash(a, "t", "s")).toBe("aaaa");
    expect(teamInviteHash(b, "t", "s")).toBe("bbbb");
  });
});
