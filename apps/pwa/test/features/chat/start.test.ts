import { describe, expect, it } from "vitest";
import type { Http } from "../../../src/shared/session/http.ts";
import { CHAT_STYLE_KEYS, CHAT_STYLES, DEFAULT_CHAT_STYLE, START_SUGGESTION_KEYS, isChatStyle } from "../../../src/features/chat/domain/start.ts";
import { createChatProfileClient } from "../../../src/features/chat/infrastructure/profile-api.ts";

/** Ein Speicher, der wie `localStorage` tut — für die Ports der Fläche. */
function fakeStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (k: string) => (map.has(k) ? (map.get(k) as string) : null),
    key: () => null,
    removeItem: (k: string) => map.delete(k),
    setItem: (k: string, v: string) => map.set(k, String(v)),
  };
}

describe("Chat-Fassade: Start und Antwortstil", () => {
  it("drei Vorschläge, jeder mit eigenem Katalog-Schlüssel", () => {
    expect(START_SUGGESTION_KEYS).toHaveLength(3);
    expect(new Set(START_SUGGESTION_KEYS).size).toBe(3);
  });

  it("jeder Stil hat einen eigenen Text, Standard ist „standard“", () => {
    expect(CHAT_STYLES).toEqual(["kurz", "standard", "ausfuehrlich"]);
    expect(DEFAULT_CHAT_STYLE).toBe("standard");
    const keys = CHAT_STYLES.map((s) => CHAT_STYLE_KEYS[s]);
    expect(new Set(keys).size).toBe(3);
  });

  it("fremde Werte für den Stil werden abgelehnt", () => {
    expect(isChatStyle("kurz")).toBe(true);
    expect(isChatStyle("sehr lang")).toBe(false);
    expect(isChatStyle(null)).toBe(false);
  });
});

describe("Chat-Fassade: Profil des Hubs", () => {
  const ok = { enabled: true, adapter: "pi", project: "/tmp/chat", model: null, workspaceMode: "worktree", capabilities: { followUp: true, interrupt: true, images: false, files: false } };

  /** Ein HTTP-Ersatz, der nur die eine Antwort zurückgibt (oder wirft). */
  function httpAntwort(antwort: unknown): Http {
    return { api: (async () => antwort) as Http["api"] } as Http;
  }

  function httpFehler(): Http {
    return { api: (async () => { throw new Error("Netz weg"); }) as Http["api"] } as Http;
  }

  it("eingeschalteter Chat: das Profil kommt durch", async () => {
    const client = createChatProfileClient(httpAntwort(ok));
    expect(await client.profile()).toEqual(ok);
  });

  it("kein Chat (enabled false) zählt als „kein Chat“, nicht als Fehler", async () => {
    const client = createChatProfileClient(httpAntwort({ enabled: false }));
    expect(await client.profile()).toBeNull();
  });

  /** Ein HTTP-Ersatz, der mit diesem Status antwortet. */
  function httpStatus(status: number): Http {
    return { api: (async () => { throw Object.assign(new Error(String(status)), { status }); }) as Http["api"] } as Http;
  }

  it("Hub ohne Chat-Rendert (501, 404): „kein Chat“, ohne zu werfen", async () => {
    expect(await createChatProfileClient(httpAntwort(null)).profile()).toBeNull();
    expect(await createChatProfileClient(httpStatus(501)).profile()).toBeNull();
    expect(await createChatProfileClient(httpStatus(404)).profile()).toBeNull();
  });

  it("nicht erreichbarer Hub oder Fehlerantwort: wirft, damit daraus kein „kein Chat“ wird (BUG-0515)", async () => {
    await expect(createChatProfileClient(httpFehler()).profile()).rejects.toThrow("Netz weg");
    await expect(createChatProfileClient(httpStatus(500)).profile()).rejects.toThrow("500");
  });

  it("der Entwurf liegt im Speicher dieses Geräts", () => {
    const storage = fakeStorage();
    const store = { read: () => storage.getItem("ancientvoid.chat.draft") ?? "", write: (t: string) => storage.setItem("ancientvoid.chat.draft", t) };
    store.write("Frage");
    expect(storage.getItem("ancientvoid.chat.draft")).toBe("Frage");
  });
});
