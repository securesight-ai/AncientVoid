import { afterEach, expect, it, vi } from "vitest";
import { paketDienste } from "../../../src/features/netz/infrastructure/paket-dienste.ts";

vi.mock("@ancientvoid/broker/client", () => ({
  brokerList: async () => ({ http: [
    { name: "github-issues", ready: true, url: "http://127.0.0.1:18500" },
    { name: "paket-modell", ready: true, url: "http://127.0.0.1:18501" },
  ] }),
}));
afterEach(() => vi.unstubAllGlobals());

it("veröffentlicht nur den Titel und trennt Modell- und GitHub-Zugang", async () => {
  const request = vi.fn().mockResolvedValueOnce(Response.json({ data: [{ id: "demo" }] }))
    .mockResolvedValueOnce(Response.json({ choices: [{ message: { content: "Privater Text" } }] }))
    .mockResolvedValueOnce(Response.json({ number: 7 }, { status: 201 }))
    .mockResolvedValueOnce(new Response(null, { status: 403 }));
  vi.stubGlobal("fetch", request);
  const api = paketDienste("test");
  expect(await api.modelle()).toEqual(["demo"]);
  expect(await api.erklaeren("demo", ["npm: test@1 · deprecated"])).toBe("Privater Text");
  const senden = await api.github();
  expect(await senden("npm: test@1 · deprecated")).toBe(7);
  expect(request.mock.calls[0]?.[0]).toBe("http://127.0.0.1:18501/v1/models");
  expect(request.mock.calls[1]?.[0]).toBe("http://127.0.0.1:18501/v1/chat/completions");
  expect(request.mock.calls[2]).toEqual(["http://127.0.0.1:18500/repos/securesight-ai/AncientVoid/issues",
    expect.objectContaining({ method: "POST", redirect: "error", body: JSON.stringify({ title: "npm: test@1 · deprecated" }) })]);
  expect(await senden("Test")).toBeNull();
});
