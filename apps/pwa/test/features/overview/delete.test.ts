import { expect, it, vi } from "vitest";
import { createOverviewHttpClient } from "../../../src/features/overview/infrastructure/api.ts";
import { createHttp } from "../../../src/shared/session/http.ts";

it.each([
  { status: 422, body: { ok: false, detail: "stop failed" } },
  { status: 202, body: { ok: true, approvalId: "pending" } },
])("kein DELETE bei unbestätigtem Stopp ($status)", async ({ status, body }) => {
  const send = vi.fn(async () => Response.json(body, { status }));
  const client = createOverviewHttpClient(createHttp({ token: () => "", send }));
  await expect(client.forHost("remote").deleteSession("abc", true)).rejects.toThrow();
  expect(send).toHaveBeenCalledExactlyOnceWith("/api/hosts/remote/sessions/abc/stop", expect.objectContaining({ method: "POST" }));
});
