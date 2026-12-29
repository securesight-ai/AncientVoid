import { describe, expect, it } from "vitest";
import { createHistoryStore } from "../../../src/features/chat/application/history-store.ts";
import type { ChatApi } from "../../../src/features/chat/application/ports.ts";
import type { ChatProfileView } from "@ancientvoid/contracts";

/** Eine Sitzung der Chat-Fläche — nur die Felder, die die Liste braucht. */
const sitzung = (id: string, projekt: string, abgelegt = false) => ({
  id,
  title: id,
  status: "idle",
  project: projekt,
  adapter: null,
  model: null,
  permissionMode: null,
  updatedAt: `2026-12-27T1${id.length}:00:00Z`,
  lastSeq: 1,
  archived: abgelegt,
});

function Speicher(sitzungen: ReturnType<typeof sitzung>[]) {
  const entfernt: string[] = [];
  const gesetzt: { history?: unknown[]; archiv?: unknown[] }[] = [];
  const api = {
    sessions: async () => sitzungen,
    remove: async (id: string) => {
      entfernt.push(id);
      sitzungen.splice(sitzungen.findIndex((one) => one.id === id), 1);
      return { ok: true };
    },
    stop: async () => ({ ok: true }),
  } as unknown as ChatApi;
  const profil = { enabled: true, project: "/srv/hub/chat" } as unknown as ChatProfileView;
  const store = createHistoryStore({ api, profile: () => profil, set: (patch) => gesetzt.push(patch), closeOpen: async () => {} });
  return { store, entfernt, gesetzt, ids: (liste?: unknown[]) => (liste ?? []).map((row) => (row as { id: string }).id) };
}

describe("chat: Verlauf-Store (application)", () => {
  it("hält laufende und abgelegte Gespräche getrennt und nur aus dem eigenen Projekt", async () => {
    const s = Speicher([sitzung("l1", "/srv/hub/chat"), sitzung("a1", "/srv/hub/chat", true), sitzung("x1", "/srv/hub/anderes")]);
    await s.store.load();
    expect(s.ids(s.gesetzt.at(-1)?.history)).toEqual(["l1"]);
    expect(s.ids(s.gesetzt.at(-1)?.archiv)).toEqual(["a1"]);
  });

  it("nach dem Löschen sind beide Listen neu geladen", async () => {
    const s = Speicher([sitzung("l1", "/srv/hub/chat"), sitzung("a1", "/srv/hub/chat", true)]);
    expect((await s.store.remove("a1")).ok).toBe(true);
    expect(s.entfernt).toEqual(["a1"]);
    expect(s.ids(s.gesetzt.at(-1)?.archiv)).toEqual([]);
    expect(s.ids(s.gesetzt.at(-1)?.history)).toEqual(["l1"]);
  });
});
