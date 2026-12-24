import { describe, expect, it, vi } from "vitest";
import { createApprovalsHttpClient } from "../../../src/features/approvals/infrastructure/api.ts";

describe("nach einer Entscheidung", () => {
  it("erfährt es die Shell sofort, bei einem Fehlschlag nicht", async () => {
    const api = vi.fn(async () => ({ id: "a1" }));
    const decided = vi.fn();
    const client = createApprovalsHttpClient({ api } as never, decided);
    await client.decideApproval("a1", "approve");
    await client.decideApprovalBiometric("a1", "approve", {} as never);
    expect(decided).toHaveBeenCalledTimes(2);
    api.mockRejectedValueOnce(new Error("409"));
    await expect(client.decideApproval("a1", "approve")).rejects.toThrow("409");
    expect(decided).toHaveBeenCalledTimes(2);
  });
});
