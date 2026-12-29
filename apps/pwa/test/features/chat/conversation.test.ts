import { describe, expect, it } from "vitest";
import type { ChatSettingsStore, ChatProfileView } from "@ancientvoid/contracts";
import { createConversation } from "../../../src/features/chat/application/conversation.ts";
import type { ChatApi, ChatCreateInput, ChatHandoverDraft, ChatHandoverInput, ChatSessionView, ChatSteerInput, ChatTailPort } from "../../../src/features/chat/application/ports.ts";
import type { ChatEvent } from "../../../src/features/chat/domain/transcript.ts";
import type { EmittedStreamFrame } from "@ancientvoid/contracts";

const profile: ChatProfileView = {
  enabled: true,
  adapter: "claude-lokal",
  project: "/srv/hub/chat",
  model: null,
  workspaceMode: "worktree",
  capabilities: { followUp: true, interrupt: true, images: false, files: false },
};

const session = (overrides: Partial<ChatSessionView> = {}): ChatSessionView => ({
  id: "s1",
  title: "Ladetarife",
  status: "working",
  project: "/srv/hub/chat",
  adapter: "claude-lokal",
  model: null,
  updatedAt: "2026-12-27T10:00:00Z",
  lastSeq: 12,
  ...overrides,
});

const ev = (seq: number, type: string, payload: Record<string, unknown>): ChatEvent => ({
  seq,
  ts: "2026-12-27T10:00:00Z",
  sessionId: "s1",
  type,
  summary: typeof payload.text === "string" ? String(payload.text) : "",
  payload,
  blobRef: null,
});

interface Harness {
  calls: { created: string[]; create: ChatCreateInput[]; steer: { id: string; input: ChatSteerInput }[]; stop: string[]; events: { id: string; afterSeq: number }[]; blob: string[]; configure: { id: string; input: { model?: string; permissionMode?: string } }[]; handoverDraft: string[]; handover: { id: string; input: ChatHandoverInput }[]; remove: { id: string }[] };
  push: (events: ChatEvent[]) => void;
  pushFrames: (frames: EmittedStreamFrame[]) => void;
  conversation: ReturnType<typeof createConversation>;
}

function harness(input: {
  profile?: ChatProfileView | null;
  sessions?: ChatSessionView[];
  session?: ChatSessionView | null;
  eventsBySession?: Record<string, ChatEvent[]>;
  blobs?: Record<string, string | null>;
  interrupt?: boolean;
  /** Was das Löschen der Reihe nach zurückgibt — der Hub lehnt eine arbeitende Sitzung mit 409 ab. */
  removeOutcomes?: Array<{ ok: boolean; status?: number; detail?: string }>;
} = {}): Harness {
  const calls = { created: [] as string[], create: [] as ChatCreateInput[], steer: [] as { id: string; input: ChatSteerInput }[], stop: [] as string[], events: [] as { id: string; afterSeq: number }[], blob: [] as string[], configure: [] as { id: string; input: { model?: string; permissionMode?: string } }[], handoverDraft: [] as string[], handover: [] as { id: string; input: ChatHandoverInput }[], remove: [] as { id: string }[] };
  const profiles: ChatProfileView | null = input.profile === undefined ? profile : input.profile;
  const sessions = [...(input.sessions ?? [session()])];
  const eventsBySession = input.eventsBySession ?? {};
  const blobs = input.blobs ?? {};
  let tailHandlers: { onEvents(events: ChatEvent[]): void; onFrames?: (frames: EmittedStreamFrame[]) => void } | null = null;

  const api: ChatApi = {
    sessions: async () => sessions,
    session: async (id) => (input.session === undefined ? session({ id }) : input.session),
    events: async (id, afterSeq) => {
      calls.events.push({ id, afterSeq });
      return eventsBySession[id] ?? [];
    },
    blob: async (id, hash) => {
      calls.blob.push(hash);
      return blobs[hash] ?? null;
    },
    create: async (body) => {
      calls.create.push(body);
      return session({ id: "neu", lastSeq: 2 });
    },
    steer: async (id, steerInput) => {
      calls.steer.push({ id, input: steerInput });
      return { ok: true };
    },
    configure: async (id, configureInput) => {
      calls.configure.push({ id, input: configureInput });
      return { ok: true };
    },
    handoverDraft: async (id): Promise<ChatHandoverDraft> => {
      calls.handoverDraft.push(id);
      return { prompt: "Bisheriger Auftrag", adapter: "claude-lokal", model: null };
    },
    handover: async (id, handoverInput) => {
      calls.handover.push({ id, input: handoverInput });
      return session({ id: "neu", adapter: handoverInput.adapter, model: handoverInput.model, status: "idle", lastSeq: 0 });
    },
    stop: async (id) => {
      calls.stop.push(id);
      return { ok: true };
    },
    remove: async (id) => {
      calls.remove.push({ id });
      const outcome = (input.removeOutcomes ?? [{ ok: true }])[Math.min(calls.remove.length - 1, (input.removeOutcomes ?? [{ ok: true }]).length - 1)];
      if (outcome.ok) {
        const at = sessions.findIndex((one) => one.id === id);
        if (at >= 0) sessions.splice(at, 1);
      }
      return outcome;
    },
  };

  const tail: ChatTailPort = {
    open: (_sessionId, handlers) => {
      tailHandlers = handlers;
      return () => {
        tailHandlers = null;
      };
    },
  };

  const settings: ChatSettingsStore = {
    get: () => ({ model: null, permissionMode: null }),
    set: () => undefined,
  };

  const conversation = createConversation({
    profile: { profile: async () => profiles },
    settings,
    api,
    tail,
    clock: () => "2026-12-27T10:00:05Z",
    onSessionCreated: (id) => calls.created.push(id),
  });

  return {
    calls,
    push: (events) => tailHandlers?.onEvents(events) ?? undefined,
    pushFrames: (frames) => tailHandlers?.onFrames?.(frames) ?? undefined,
    conversation,
  };
}

describe("chat: Unterhaltung (application)", () => {
  it("lädt Profil und Verlauf des Chat-Arbeitsplatzes", async () => {
    const h = harness({
      sessions: [
        session(),
        { ...session(), id: "s9", project: "/srv/hub/anderes" },
        { ...session(), id: "s8", adapter: "pi" },
        { ...session(), id: "s7", title: null },
      ],
    });
    await h.conversation.start(null);
    const state = h.conversation.state();
    expect(state.profile?.enabled).toBe(true);
    expect(state.history.map((row) => row.id)).toEqual(["s1", "s8", "s7"]);
    expect(state.sessionId).toBeNull();
  });

  it("legt die erste Frage als Sitzung an — Adapter und Projekt aus dem Profil, Stil am Promptende", async () => {
    const h = harness({ eventsBySession: { neu: [ev(1, "user", { text: "Was kostet Laden in Köln?" }), ev(2, "assistant", { text: "Zwischen 0,39 und 0,79 €/kWh." })] } });
    await h.conversation.start(null);
    await h.conversation.send("Was kostet Laden in Köln?", "ausfuehrlich");
    expect(h.calls.create).toHaveLength(1);
    expect(h.calls.created).toEqual(["neu"]);
    expect(h.calls.create[0]).toMatchObject({
      adapter: "claude-lokal",
      project: "/srv/hub/chat",
      prompt: "Was kostet Laden in Köln?\n\nBitte antworte ausführlich und strukturiert: Ergebnis, Begründung und konkrete Schritte.\n[[av-chat-stil:ausfuehrlich]]",
    });
    const state = h.conversation.state();
    expect(state.sessionId).toBe("neu");
    expect(state.entries.map((entry) => entry.kind)).toEqual(["question", "answer"]);
    expect(state.entries[0]).toMatchObject({ text: "Was kostet Laden in Köln?" });
  });

  it("lädt ein Ereignisfenster bis zur Sitzungs-Kante und hängt die Leitung an", async () => {
    const wide = harness({ session: session({ lastSeq: 5000 }), eventsBySession: { s1: [ev(4001, "assistant", { text: "Ältere Antwort" })] } });
    await wide.conversation.openSession("s1");
    expect(wide.calls.events).toEqual([{ id: "s1", afterSeq: 3000 }]);
    expect(wide.conversation.state().entries.map((entry) => entry.kind)).toEqual(["answer"]);

    const h = harness({ eventsBySession: { s1: [ev(1, "user", { text: "Startfrage" }), ev(2, "assistant", { text: "Erste Antwort" })] } });
    await h.conversation.openSession("s1");
    expect(h.conversation.state().entries.map((entry) => entry.kind)).toEqual(["question", "answer"]);
    expect(h.conversation.state().status).toBe("writing");
    h.push([ev(3, "user", { text: "Und nachts?" }), ev(4, "assistant", { text: "Nachts günstiger." }), ev(5, "system", { kind: "session.turn_end" })]);
    const state = h.conversation.state();
    expect(state.entries.map((entry) => entry.kind)).toEqual(["question", "answer", "question", "answer"]);
    expect(state.status).toBe("done");
  });

  it("verlässt die Freigabezeile nach der Entscheidung und verliert sie nicht an alte Gates", async () => {
    const waiting = harness({ session: session({ status: "waiting_approval" }), eventsBySession: { s1: [ev(1, "gate", {})] } });
    await waiting.conversation.openSession("s1");
    expect(waiting.conversation.state().status).toBe("approval");
    waiting.push([ev(2, "system", { kind: "session.approval_decided", status: "approved" })]);
    expect(waiting.conversation.state().status).toBe("working");
    waiting.push([ev(3, "system", { kind: "session.approval_decided", status: "rejected" })]);
    expect(waiting.conversation.state().status).toBe("interrupted");

    const stopped = harness({ session: session({ status: "stopped" }), eventsBySession: { s1: [ev(1, "gate", {})] } });
    await stopped.conversation.openSession("s1");
    expect(stopped.conversation.state().status).toBe("interrupted");

    // Beim Eintreffen des Gates ist der zuletzt geladene Sitzungsstatus noch „working“.
    // Das frische Gate muss trotzdem als Freigabe erscheinen, sonst bleibt die Karte verborgen.
    const fresh = harness({ session: session({ status: "working" }), eventsBySession: { s1: [ev(1, "tool_use", {})] } });
    await fresh.conversation.openSession("s1");
    expect(fresh.conversation.state().status).toBe("working");
    fresh.push([ev(2, "gate", {})]);
    expect(fresh.conversation.state().status).toBe("approval");
    expect(fresh.conversation.state().neededApproval).toBe(true);
  });

  it("hängt Anhang-Ids an die neue Sitzung und an die Folgefrage", async () => {
    const fresh = harness();
    await fresh.conversation.send("Was sagt dieses Foto?", "standard", ["sha256-1", "sha256-2"]);
    expect(fresh.calls.create[0]?.attachmentIds).toEqual(["sha256-1", "sha256-2"]);

    const running = harness({ eventsBySession: { s1: [ev(1, "user", { text: "Start" }), ev(2, "system", { kind: "session.turn_end" })] } });
    await running.conversation.openSession("s1");
    await running.conversation.send("Und das Dokument?", "kurz", ["sha256-3"]);
    expect(running.calls.steer[0]?.input.attachmentIds).toEqual(["sha256-3"]);
  });

  it("folgt in einer laufenden Sitzung mit Warteschlange und eigener Zeile bis der Hub sie meldet", async () => {
    const h = harness({ eventsBySession: { s1: [ev(1, "user", { text: "Start" }), ev(2, "system", { kind: "session.turn_end" })] } });
    await h.conversation.openSession("s1");
    await h.conversation.send("Und nachts?", "kurz");
    expect(h.calls.steer).toHaveLength(1);
    expect(h.calls.steer[0]).toMatchObject({ id: "s1", input: { text: "Und nachts?\n\nBitte halte die Antwort kurz: maximal drei Sätze, ohne Vorrede.\n[[av-chat-stil:kurz]]" } });
    let state = h.conversation.state();
    expect(state.pending.map((entry) => entry.text)).toEqual(["Und nachts?"]);
    h.push([ev(3, "user", { text: "Und nachts?\n\nBitte halte die Antwort kurz: maximal drei Sätze, ohne Vorrede.\n[[av-chat-stil:kurz]]" })]);
    state = h.conversation.state();
    expect(state.pending).toEqual([]);
    expect(state.entries.filter((entry) => entry.kind === "question").map((entry) => entry.text)).toEqual(["Start", "Und nachts?"]);
  });

  it("reiht ein, während ein Zug läuft, und sendet sonst direkt", async () => {
    const busy = harness({ eventsBySession: { s1: [ev(1, "user", { text: "Frage" }), ev(2, "thinking", { text: "…" })] } });
    await busy.conversation.openSession("s1");
    await busy.conversation.send("Nochwas", "standard");
    expect(busy.calls.steer[0]?.input.queue).toBe(true);

    const calm = harness({ eventsBySession: { s1: [ev(1, "user", { text: "Frage" }), ev(2, "system", { kind: "session.turn_end" })] } });
    await calm.conversation.openSession("s1");
    await calm.conversation.send("Nochwas", "standard");
    expect(calm.calls.steer[0]?.input.queue).toBeUndefined();
  });

  it("stoppt nur, wenn der Hub Unterbrechen meldet", async () => {
    const h = harness();
    await h.conversation.openSession("s1");
    await h.conversation.stop();
    expect(h.calls.stop).toEqual(["s1"]);

    const noInterrupt = harness({
      profile: { ...profile, capabilities: { ...profile.capabilities, interrupt: false } },
    });
    await noInterrupt.conversation.openSession("s1");
    await noInterrupt.conversation.stop();
    expect(noInterrupt.calls.stop).toEqual([]);
  });

  it("löscht ein Gespräch aus dem Verlauf und zieht die Liste neu", async () => {
    const h = harness({ sessions: [session({ id: "s1", title: "Erst" }), session({ id: "s2", title: "Zweit" })] });
    await h.conversation.start(null);
    expect(h.conversation.state().history.map((row) => row.id)).toEqual(["s1", "s2"]);

    const ack = await h.conversation.removeSession("s1");
    expect(ack.ok).toBe(true);
    expect(h.calls.remove).toEqual([{ id: "s1" }]);
    expect(h.conversation.state().history.map((row) => row.id)).toEqual(["s2"]);
    expect(h.conversation.state().error).toBeNull();
  });

  it("schließt eine arbeitende Sitzung und löscht sie danach", async () => {
    const busy = { ok: false, status: 409, detail: "Die Session läuft noch — erst stoppen, dann löschen." };
    const h = harness({ removeOutcomes: [busy, { ok: true }] });
    await h.conversation.start(null);
    expect((await h.conversation.removeSession("s1")).ok).toBe(true);
    expect(h.calls.stop).toEqual(["s1"]);
    expect(h.calls.remove.length).toBe(2);
    expect(h.conversation.state().history).toEqual([]);
    expect(h.conversation.state().error).toBeNull();
  });

  it("meldet ein Gespräch ehrlich, das sich nicht schließen lässt, statt zu löschen", async () => {
    const busy = { ok: false, status: 409, detail: "Die Session läuft noch — erst stoppen, dann löschen." };
    const h = harness({ removeOutcomes: Array.from({ length: 8 }, () => busy) });
    await h.conversation.start(null);
    expect((await h.conversation.removeSession("s1")).ok).toBe(false);
    expect(h.calls.stop).toEqual(["s1"]);
    expect(h.conversation.state().error?.key).toBe("chat.err_delete_running");
    expect(h.conversation.state().history.map((row) => row.id)).toEqual(["s1"]);
  });

  it("verlässt die gelöschte Unterhaltung, wenn sie gerade offen war", async () => {
    const h = harness();
    await h.conversation.openSession("s1");
    expect((await h.conversation.removeSession("s1")).ok).toBe(true);
    expect(h.conversation.state().sessionId).toBeNull();
    expect(h.conversation.state().entries).toEqual([]);
  });

  it("holt eine ausgelagerte Antwort vollständig und meldet einen Fehlversuch ehrlich", async () => {
    const offloaded: ChatEvent = { ...ev(2, "assistant", { preview: "Anfang…" }), summary: "Anfang…", blobRef: "sha256:abc" };
    const ok = harness({ eventsBySession: { s1: [offloaded] }, blobs: { abc: "Anfang und Ende der Antwort." } });
    await ok.conversation.openSession("s1");
    expect(ok.calls.blob).toEqual(["abc"]);
    expect(ok.conversation.state().entries[0]).toMatchObject({ text: "Anfang und Ende der Antwort." });
    expect(ok.conversation.state().incomplete).toBe(false);

    const missing = harness({ eventsBySession: { s1: [offloaded] } });
    await missing.conversation.openSession("s1");
    expect(missing.conversation.state().incomplete).toBe(true);
    expect(missing.conversation.state().error?.key).toBe("chat.err_incomplete");
  });

  it("lädt eine später eintreffende Auslagerung nach — und holt nicht ewig nach", async () => {
    const offloaded: ChatEvent = { ...ev(3, "assistant", { preview: "Anfang…" }), summary: "Anfang…", blobRef: "sha256:abc" };
    const h = harness({ eventsBySession: { s1: [ev(1, "user", { text: "Preis?" })] } });
    await h.conversation.openSession("s1");
    h.push([offloaded]);
    await new Promise((ready) => setTimeout(ready, 0));
    h.push([offloaded]);
    await new Promise((ready) => setTimeout(ready, 0));
    // Genau ein Versuch: ohne die Grenze dreht die Fläche zwischen Nachladen und Neubau.
    expect(h.calls.blob).toEqual(["abc"]);
    expect(h.conversation.state().incomplete).toBe(true);
    expect(h.conversation.state().error?.key).toBe("chat.err_incomplete");
  });

  it("zeigt eine nicht holbare lange Antwort nur einmal", async () => {
    const offloaded: ChatEvent = { ...ev(2, "assistant", { preview: "Anfang…" }), summary: "Anfang…", blobRef: "sha256:abc" };
    const h = harness({ eventsBySession: { s1: [ev(1, "user", { text: "Preis?" })] } });
    await h.conversation.openSession("s1");
    h.pushFrames([{ turnId: "t1", stream: "assistant", seq: 0, text: "Anfang und das Ende der langen Antwort.", final: true }]);
    expect(h.conversation.state().live.text).toBe("Anfang und das Ende der langen Antwort.");
    h.push([offloaded]);
    await new Promise((ready) => setTimeout(ready, 0));
    const state = h.conversation.state();
    // Der Volltext ist nicht zu holen: die gewachsene Blase gibt ab, sonst stünde dieselbe
    // Antwort zweimal in der Fläche — einmal abgeschnitten, einmal vollständig.
    expect(state.live.text).toBe("");
    expect(state.entries.filter((entry) => entry.kind === "answer")).toHaveLength(1);
    expect(state.incomplete).toBe(true);
  });

  it("vergisst fehlgeschlagene Volltexte beim Wechsel der Unterhaltung", async () => {
    const alt: ChatEvent = { ...ev(2, "assistant", { preview: "Anfang…" }), summary: "Anfang…", blobRef: "sha256:alt" };
    const neu: ChatEvent = { ...ev(2, "assistant", { preview: "Neuer Anfang…" }), summary: "Neuer Anfang…", blobRef: "sha256:neu" };
    const h = harness({ eventsBySession: { s1: [alt], s2: [neu] }, blobs: { neu: "Neuer Anfang und sein Ende." } });
    await h.conversation.openSession("s1");
    expect(h.conversation.state().incomplete).toBe(true);
    await h.conversation.openSession("s2");
    // Dieselbe Ereignisnummer, andere Unterhaltung: der Fehlversuch dort darf hier nicht gelten.
    expect(h.calls.blob).toEqual(["alt", "neu"]);
    expect(h.conversation.state().entries[0]).toMatchObject({ text: "Neuer Anfang und sein Ende." });
  });

  it("rechnet Quellen und Folgefragen zur letzten Antwort", async () => {
    const h = harness({
      eventsBySession: {
        s1: [
          ev(1, "user", { text: "Wo finde ich Preise?" }),
          ev(2, "assistant", { text: "Hier: [Tarifübersicht](https://example.org/tarif) und [Rechner](https://example.org/rechner)." }),
        ],
      },
    });
    await h.conversation.openSession("s1");
    const ready = h.conversation.ready();
    expect(ready?.sources.map((source) => source.url)).toEqual(["https://example.org/tarif", "https://example.org/rechner"]);
    expect(ready?.followUps).toEqual(["summarize_sources", "deeper"]);
  });

  it("ohne Chat auf diesem Hub bleibt die Fläche ablehnend statt zu senden", async () => {
    const h = harness({ profile: null });
    await h.conversation.start(null);
    await h.conversation.send("Hallo?", "standard");
    expect(h.calls.create).toEqual([]);
    expect(h.calls.steer).toEqual([]);
    expect(h.conversation.state().error?.key).toBe("chat.off");
  });

  it("ändert nur das vom Harness gemeldete Modell, nachdem die Fläche bestätigt hat", async () => {
    const h = harness();
    await h.conversation.start("s1");
    const ack = await h.conversation.configure({ model: "claude-4.5" });
    expect(ack.ok).toBe(true);
    expect(h.calls.configure).toEqual([{ id: "s1", input: { model: "claude-4.5" } }]);
    expect(h.conversation.state().session?.model).toBeNull();
  });

  it("übergibt einen Harness-Wechsel nur an den bestehenden Handover-Weg", async () => {
    const h = harness();
    await h.conversation.start("s1");
    const ack = await h.conversation.handoverTo("pi", "pi-large");
    expect(ack.ok).toBe(true);
    expect(h.calls.handoverDraft).toEqual(["s1"]);
    expect(h.calls.handover[0]).toEqual({
      id: "s1",
      input: { adapter: "pi", model: "pi-large", prompt: "Bisheriger Auftrag" },
    });
    expect(h.calls.created).toEqual(["neu"]);
  });

});
