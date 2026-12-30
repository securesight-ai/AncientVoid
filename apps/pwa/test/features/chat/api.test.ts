import { describe, expect, it, vi } from "vitest";
import type { Http } from "../../../src/shared/session/http.ts";
import { createChatApi } from "../../../src/features/chat/infrastructure/api.ts";
import { createChatSearchPort } from "../../../src/features/chat/infrastructure/search-api.ts";

describe("Chat: Volltext einer ausgelagerten Nachricht", () => {
  const blob = (raw: string) => createChatApi({ http: { apiResponse: async () => new Response(raw) } as unknown as Http }).blob("s1", "abc");

  it("gibt den Text zurück, nicht das Ereignis darum herum", async () => {
    expect(await blob(JSON.stringify({ text: "Zeile eins\nZeile zwei", model: "x" }))).toBe("Zeile eins\nZeile zwei");
  });

  it("lässt alles andere, wie es ist", async () => {
    expect(await blob("schon Text")).toBe("schon Text");
    expect(await blob("42")).toBe("42");
  });
});

describe("Chat: Anfrage der Gesprächssuche", () => {
  it("verpackt Sonderzeichen und schickt den Zeitraum als Weltzeit", async () => {
    const api = vi.fn(async () => ({}));
    const port = createChatSearchPort({ http: { api } as unknown as Http });
    const { signal } = new AbortController();
    await port.words({ project: "/srv/chat & mehr", q: "50 % Öl?", from: new Date("2026-12-29T00:00:00+01:00"), to: null }, signal);
    expect(api).toHaveBeenCalledWith("/api/search/conversations?project=%2Fsrv%2Fchat+%26+mehr&q=50+%25+%C3%96l%3F&from=2026-12-28T23%3A00%3A00.000Z", { signal });
    await port.meaning({ project: "/srv", q: "Tier" }, signal);
    expect(api).toHaveBeenLastCalledWith("/api/search/conversations/meaning?project=%2Fsrv&q=Tier", { signal });
  });
});
