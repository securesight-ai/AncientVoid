import { describe, expect, it } from "vitest";
import type { ChatEvent } from "../../../src/features/chat/domain/transcript.ts";
import { tChat } from "../../../src/features/chat/i18n.ts";
import { errorText } from "../../../src/features/chat/presentation/error-text.ts";
import { busyDelete, ev, harness, profile, session } from "./conversation-harness.ts";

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

  it("schickt den Standort neben der Frage, nie in ihrem Text, und nimmt ihn nach dem Ausschalten zurück (ADR-0193)", async () => {
    const position = { lat: 51.9634, lon: 7.6257, accuracyM: 14, at: "2026-12-30T13:29:30+01:00" };
    const an = harness({ position });
    await an.conversation.start(null);
    await an.conversation.send("Döner?", "standard");
    await an.conversation.send("Und Pizza?", "standard");
    expect(an.calls.create[0]).toMatchObject({ position });
    expect(an.calls.steer[0]!.input).toMatchObject({ position });
    expect(an.calls.create[0]!.prompt + an.calls.steer[0]!.input.text).not.toContain("51.9");
    const aus = harness();
    await aus.conversation.start(null);
    await aus.conversation.send("Döner?", "standard");
    await aus.conversation.send("Und Pizza?", "standard");
    expect(aus.calls.create[0]).not.toHaveProperty("position");
    expect(aus.calls.steer[0]!.input).toMatchObject({ position: null });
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

  it("eine vor der ersten Frage gewählte Denkstufe geht mit ihr mit und gilt nur für dieses Gespräch", async () => {
    const h = harness({ session: session({ id: "neu" }) });
    await h.conversation.openSession(null);
    await h.conversation.configure({ effort: "low" });
    expect(h.conversation.state().startEffort).toBe("low");
    await h.conversation.send("Hallo", "standard");
    expect(h.calls.create[0]).toMatchObject({ effort: "low" });
    expect(h.conversation.state().startEffort).toBeNull();
  });

  it("sagt, ob gesendet wurde: „Nicht senden“ bei einem Geheimnis ist kein Fehler, ein Ausfall schon", async () => {
    const eventsBySession = { s1: [ev(1, "user", { text: "Start" })] };
    const gut = harness({ eventsBySession });
    await gut.conversation.openSession("s1");
    expect(await gut.conversation.send("Hallo", "standard")).toBe(true);

    const angehalten = harness({ eventsBySession, steerAck: { ok: false, status: 428 } });
    await angehalten.conversation.openSession("s1");
    expect(await angehalten.conversation.send("Sudo pw ist geheim", "standard")).toBe(false);
    expect(angehalten.conversation.state()).toMatchObject({ error: null, pending: [] });

    const weg = harness({ eventsBySession, steerAck: { ok: false, detail: "Hub weg" } });
    await weg.conversation.openSession("s1");
    expect(await weg.conversation.send("Hallo", "standard")).toBe(false);
    expect(weg.conversation.state().error).toEqual({ key: "chat.err_send", detail: "Hub weg" });
  });

  it("zieht ein Gespräch nach einer Frage und nach der fertigen Antwort im Verlauf nach oben (P0079)", async () => {
    const h = harness({
      sessions: [session({ id: "neu", activityAt: "2026-12-27T12:00:00Z" }), session({ id: "s1", activityAt: "2026-12-27T10:00:00Z" })],
      eventsBySession: { s1: [ev(1, "user", { text: "Start" }), ev(2, "system", { kind: "session.turn_end" })] },
    });
    await h.conversation.start("s1");
    expect(h.conversation.state().history.map((row) => row.id)).toEqual(["neu", "s1"]);
    // Der Hub schreibt beim Annehmen der Frage die letzte Aktivität fort.
    h.sessions[1] = session({ id: "s1", activityAt: "2026-12-27T13:00:00Z" });
    await h.conversation.send("Und morgen?", "standard");
    await Promise.resolve();
    expect(h.conversation.state().history.map((row) => row.id)).toEqual(["s1", "neu"]);
    // Die fertige Antwort bringt die neue Zeit in den Verlauf.
    h.push([ev(3, "user", { text: "Und morgen?" }), ev(4, "thinking", { text: "…" })]);
    h.sessions[1] = session({ id: "s1", activityAt: "2026-12-27T13:05:00Z" });
    h.push([ev(5, "assistant", { text: "Sonnig." }), ev(6, "system", { kind: "session.turn_end" })]);
    await Promise.resolve();
    expect(h.conversation.state().history[0]).toMatchObject({ id: "s1", activityAt: "2026-12-27T13:05:00Z" });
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

  it("reiht ein, während das Gespräch zusammengefasst wird — der Hub lehnte die Frage sonst ab (BUG-0529)", async () => {
    const h = harness({ eventsBySession: { s1: [ev(1, "user", { text: "Frage" }), ev(2, "assistant", { text: "Antwort" }), ev(3, "system", { kind: "pi.compaction_start" })] } });
    await h.conversation.openSession("s1");
    await h.conversation.send("Nochwas", "standard");
    expect(h.calls.steer[0]?.input.queue).toBe(true);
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

  it("löscht ein Gespräch, zieht die Liste neu und verlässt die offene Unterhaltung", async () => {
    const h = harness({ sessions: [session({ id: "s1", title: "Erst" }), session({ id: "s2", title: "Zweit" })] });
    await h.conversation.openSession("s1");
    expect((await h.conversation.removeSession("s1")).ok).toBe(true);
    expect(h.calls.remove).toEqual([{ id: "s1" }]);
    expect(h.conversation.state().history.map((row) => row.id)).toEqual(["s2"]);
    expect(h.conversation.state().sessionId).toBeNull();
    expect(h.conversation.state().entries).toEqual([]);
    expect(h.conversation.state().error).toBeNull();
  });

  it("schließt eine arbeitende Sitzung und löscht sie danach", async () => {
    const h = harness({ removeOutcomes: [busyDelete, { ok: true }] });
    await h.conversation.start(null);
    expect((await h.conversation.removeSession("s1")).ok).toBe(true);
    expect(h.calls.stop).toEqual(["s1"]);
    expect(h.calls.remove.length).toBe(2);
    expect(h.conversation.state().history).toEqual([]);
    expect(h.conversation.state().error).toBeNull();
  });

  it("meldet ein Gespräch ehrlich, das sich nicht schließen lässt, statt zu löschen", async () => {
    const h = harness({ removeOutcomes: Array.from({ length: 8 }, () => busyDelete) });
    await h.conversation.start(null);
    expect((await h.conversation.removeSession("s1")).ok).toBe(false);
    expect(h.calls.stop).toEqual(["s1"]);
    expect(h.conversation.state().error?.key).toBe("chat.err_delete_running");
    expect(h.conversation.state().history.map((row) => row.id)).toEqual(["s1"]);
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

  it("rechnet Quellen zur letzten Antwort", async () => {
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

  it("merkt sich für neue Gespräche nur, was dort passt: kein Modell eines anderen Assistenten, und eine Denkstufe löscht nichts", async () => {
    const own = harness();
    await own.conversation.start("s1");
    await own.conversation.configure({ model: "claude-4.5" });
    await own.conversation.configure({ effort: "low" });
    expect(own.calls.remembered).toEqual([{ model: "claude-4.5" }, {}]);
    const other = harness({ session: session({ adapter: "pi" }) });
    await other.conversation.start("s1");
    await other.conversation.configure({ model: "paiton/q4pide" });
    expect(other.calls.remembered).toEqual([{}]);
    expect(other.calls.configure).toEqual([{ id: "s1", input: { model: "paiton/q4pide" } }]);
  });

  it("eine abgelehnte Denkstufe nennt den Grund des Hubs; gelingt der nächste Versuch, ist die Meldung weg (sim/P0081)", async () => {
    const h = harness({ configureAcks: [{ ok: false, detail: "FreeHand: Denkstufe lässt sich erst nach dem laufenden Zug wechseln" }] });
    await h.conversation.start("s1");
    expect((await h.conversation.configure({ effort: "none" })).ok).toBe(false);
    const refused = h.conversation.state().error;
    expect(refused).toEqual({ key: "chat.settings_failed", detail: "FreeHand: Denkstufe lässt sich erst nach dem laufenden Zug wechseln" });
    expect(errorText(refused!)).toBe(`${tChat("chat.settings_failed")} FreeHand: Denkstufe lässt sich erst nach dem laufenden Zug wechseln`);
    await h.conversation.configure({ effort: "none" });
    expect(h.conversation.state().error).toBeNull();
  });

  it("andere Chat-Fehler bleiben ohne technischen Zusatz", () => {
    expect(errorText({ key: "chat.err_stop", detail: "HTTP 500" })).toBe(tChat("chat.err_stop"));
    expect(errorText({ key: "chat.settings_failed" })).toBe(tChat("chat.settings_failed"));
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
