/**
 * EPIC-P112 T112.143 — Kennzeichnung der drei Regeln, die aus der Composition in die Anwendung zogen:
 * Journal-Ereignis und Anhang-Faltung eines Prompts (Domain) und der Fokusvorschlag (SessionTitles).
 */
import { describe, expect, it } from "vitest";
import { AGENT_TOKEN_PREFIX, FLEET_TOKEN_PREFIX, basicFeatures, type EmittedEvent, type NormalizedEvent, type PromptAttachment, type SessionRecord } from "@ancientvoid/contracts";
import { SessionPrompt, type SessionPromptDeps } from "../../../src/features/sessions/application/session-prompt.ts";
import { SessionTitles, type SessionTitlesDeps } from "../../../src/features/sessions/application/session-titles.ts";
import type { EventLog } from "../../../src/features/sessions/application/ports.ts";
import type { LiveSession } from "../../../src/features/sessions/domain/session-state.ts";
import { promptEvent, promptForAdapter } from "../../../src/features/sessions/domain/session-prompt.ts";

const attachment: PromptAttachment = {
  id: "a1", name: "shot.png", mimeType: "image/png", kind: "image", bytes: 2048, path: "/data/a1.png", text: null, method: null,
};

function session(record: Partial<SessionRecord> = {}): LiveSession {
  return {
    record: { id: "s1", adapter: "dummy", title: null, originIntent: null, focus: null, ...record } as LiveSession["record"],
    adapter: {} as LiveSession["adapter"],
  } as LiveSession;
}

describe("promptEvent", () => {
  it("fasst den Text bis 200 Zeichen auf; ohne Text zählt es die Anhänge", () => {
    const text = "x".repeat(250);
    expect(promptEvent(text, "pc", undefined)).toMatchObject({ type: "user", summary: "x".repeat(200), payload: { kind: "session.prompt", text, actor: "pc" } });
    expect(promptEvent("", undefined, [attachment, attachment])).toMatchObject({ summary: "2 Anhang/Anhänge", payload: { actor: null } });
  });

  it("trägt die Anhänge als Verweis ein — ohne Pfad und ohne ausgelesenen Text", () => {
    expect(promptEvent("Schau", "pc", [attachment]).payload.attachments).toEqual([
      { id: "a1", name: "shot.png", mimeType: "image/png", kind: "image", bytes: 2048, method: null },
    ]);
    expect("attachments" in promptEvent("Schau", "pc", []).payload).toBe(false);
  });
});

describe("promptForAdapter", () => {
  const input = { kind: "prompt" as const, text: "Schau", attachments: [attachment] };

  it("lässt den Eingang, wo der Adapter Bilder oder Dateien nimmt", () => {
    expect(promptForAdapter(input, basicFeatures({ images: true }))).toBe(input);
    expect(promptForAdapter(input, basicFeatures({ files: true }))).toBe(input);
    const plain = { text: "Nur Text" };
    expect(promptForAdapter(plain, undefined)).toBe(plain);
  });

  it("faltet die Anhänge in den Text, wo der Adapter keins von beiden nimmt", () => {
    for (const features of [basicFeatures(), undefined]) {
      const folded = promptForAdapter(input, features);
      expect(folded.text).toContain("[Anhang 1: shot.png (image/png, 2 KB)");
      expect("attachments" in folded).toBe(false);
    }
  });
});

describe("SessionPrompt", () => {
  const build = (sessionOrigin: SessionPromptDeps["sessionOrigin"], featuresOf: SessionPromptDeps["featuresOf"] = () => undefined) => {
    const emitted: EmittedEvent[] = [];
    const prompt = new SessionPrompt({
      sessionOrigin,
      emitEvents: async (_s, events) => { emitted.push(...events); },
      clearDone: async () => {},
      featuresOf,
    });
    return { prompt, emitted };
  };

  it("benennt eine neue Session mit dem ersten Auftrag und hält ihren Ursprung fest", async () => {
    const asked: string[] = [];
    const { prompt, emitted } = build(async (record) => { asked.push(record.id); return "Alter Auftrag"; });
    const s = session();
    await prompt.emit(s, "Karte überarbeiten", "pc");
    await prompt.emit(s, "Und die Tests", "pc");
    expect(s.record).toMatchObject({ title: "Karte überarbeiten", originIntent: "Alter Auftrag" });
    expect(s.titlePrompt).toBe("Karte überarbeiten");
    expect(asked).toEqual(["s1"]);
    expect(emitted.map((e) => e.payload.text)).toEqual(["Karte überarbeiten", "Und die Tests"]);
  });

  it("ohne Ursprung im Journal stammt er aus dem ersten Auftrag", async () => {
    const { prompt } = build(async () => null);
    const s = session();
    await prompt.emit(s, "Karte überarbeiten");
    expect(s.record.originIntent).toBe("Karte überarbeiten");
  });

  it("das Ziel einer Übergabe erbt Titel und Ursprung — sein Auftrag ändert beides nicht", async () => {
    let asked = 0;
    const { prompt } = build(async () => { asked++; return null; });
    const s = session({ handoverFrom: "s0", title: "Karte überarbeiten", originIntent: "Karte überarbeiten" });
    await prompt.emit(s, "Druckerspeicher leeren");
    expect(s.record).toMatchObject({ title: "Karte überarbeiten", originIntent: "Karte überarbeiten" });
    expect(asked).toBe(0);
  });

  it("ein Fehler beim Lesen des Ursprungs stoppt den Auftrag: nichts geht ins Journal", async () => {
    const { prompt, emitted } = build(async () => { throw new Error("Journal defekt"); });
    const s = session();
    await expect(prompt.emit(s, "Karte überarbeiten", "pc")).rejects.toThrow("Journal defekt");
    expect(emitted).toEqual([]);
    expect(s.titlePrompt).toBeUndefined();
  });

  it("gibt den Eingang in der Form, die der Adapter der Session nimmt", () => {
    const seen: string[] = [];
    const { prompt } = build(async () => null, (adapter) => { seen.push(adapter); return basicFeatures(); });
    expect(prompt.forAdapter(session({ adapter: "talky" }), { text: "Schau", attachments: [attachment] }).text).toContain("[Anhang 1: shot.png");
    expect(seen).toEqual(["talky"]);
  });
});

describe("SessionTitles.suggestFocus", () => {
  const reply = (content: string) =>
    (async () => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content } }] }) })) as unknown as typeof fetch;

  function build(over: Partial<SessionTitlesDeps> = {}) {
    const log: string[] = [];
    const record = { id: "s1", focus: null } as SessionRecord;
    const titles = new SessionTitles({
      titleModel: { url: "http://m", model: "x", fetch: reply("Login reparieren") },
      store: { replay: async () => [{ type: "user", payload: { text: "Baue das Login" } }] } as unknown as EventLog,
      persist: (r) => { log.push(`persist:${r.focus?.text ?? "—"}`); },
      emitSystem: async (_s, kind) => { log.push(kind); },
      loggerWarn: () => undefined,
      require: () => record,
      live: () => undefined,
      openStopped: () => undefined,
      chainWork: (_id, work) => { log.push("chain"); return work(); },
      ...over,
    });
    return { titles, record, log };
  }

  it("fragt das Modell außerhalb der Kette; Ereignis und Persistenz laufen in ihr", async () => {
    const log: string[] = [];
    const live = session();
    const titles = new SessionTitles({
      titleModel: {
        url: "http://m", model: "x",
        fetch: (async () => { log.push("model"); return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: "Login reparieren" } }] }) }; }) as unknown as typeof fetch,
      },
      store: { replay: async () => [{ type: "user", payload: { text: "Baue das Login" } }] } as unknown as EventLog,
      persist: () => { log.push("persist"); },
      emitSystem: async (_s, kind) => { log.push(kind); },
      loggerWarn: () => undefined,
      require: () => live.record,
      live: () => live,
      openStopped: () => undefined,
      chainWork: (_id, work) => { log.push("chain"); return work(); },
    });
    await titles.suggestFocus("s1", "pc");
    expect(log).toEqual(["model", "chain", "session.focus", "persist"]);
  });

  it("setzt den Vorschlag des Modells in der Kette: erst das Ereignis, dann die Persistenz", async () => {
    const live = session();
    const { titles, log } = build({ live: () => live, require: () => live.record });
    expect(await titles.suggestFocus("s1", "pc")).toBe(live.record);
    expect(live.record.focus).toMatchObject({ text: "Login reparieren", source: "model" });
    expect(log).toEqual(["chain", "session.focus", "persist:Login reparieren"]);
  });

  it("nur Menschen und die Flotte; ein Agent wird abgewiesen, bevor das Modell gefragt wird", async () => {
    const { titles, log } = build();
    await expect(titles.suggestFocus("s1", `${AGENT_TOKEN_PREFIX}1`)).rejects.toThrow("Nur Menschen dürfen einen Fokus vorschlagen lassen.");
    expect(log).toEqual([]);
    await expect(titles.suggestFocus("s1", `${FLEET_TOKEN_PREFIX}1`)).resolves.toBeDefined();
  });

  it("ohne Vorschlag des Modells bleibt der Fokus, wie er war", async () => {
    const blank = build({ titleModel: { url: "http://m", model: "x", fetch: reply("") } });
    await expect(blank.titles.suggestFocus("s1", "pc")).rejects.toThrow("Kein Fokusvorschlag verfügbar");
    await expect(build({ titleModel: undefined }).titles.suggestFocus("s1", "pc")).rejects.toThrow("Kein Modell für Namensvorschläge konfiguriert");
    expect(blank.record.focus).toBeNull();
    expect(blank.log).toEqual([]);
  });

  it("BUG-0471: der Fokusvorschlag liest die letzte Antwort als Nachricht, nicht ihren letzten Abschnitt", async () => {
    const gesendet: string[] = [];
    const ereignis = (type: "user" | "assistant", text: string, seq: number): NormalizedEvent => ({ seq, ts: "2026-12-25T10:00:00.000Z", sessionId: "s1", type, summary: text, payload: { text }, blobRef: null });
    const { titles } = build({
      titleModel: {
        url: "http://m", model: "x",
        fetch: (async (_url: unknown, init?: RequestInit) => {
          gesendet.push(String(init?.body));
          return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: "Login reparieren" } }] }) };
        }) as unknown as typeof fetch,
      },
      store: {
        replay: async () => [ereignis("user", "Baue das Login", 1), ereignis("assistant", "Das Login steht wieder: ", 2), ereignis("assistant", "Token-Erneuerung repariert.", 3)],
      } as unknown as EventLog,
    });
    await titles.requestFocusTitle("s1");
    expect(gesendet[0]).toContain("Anfang der Antwort:\\nDas Login steht wieder: Token-Erneuerung repariert.");
  });

  it("ändert den Fokus nicht, wenn jemand ihn während der Anfrage gesetzt hat", async () => {
    let current = { id: "s1", focus: null } as SessionRecord;
    const { titles, log } = build({ require: () => current });
    const run = titles.suggestFocus("s1", "pc");
    current = { ...current, focus: { text: "Anderer Fokus", source: "handoff", setAt: "2026-12-21T00:00:00.000Z" } };
    await expect(run).rejects.toThrow("Der Fokus wurde während der Anfrage geändert.");
    expect(log).toEqual(["chain"]);
  });

  it("eine angehaltene Session wird für das Ereignis geöffnet", async () => {
    const stopped = session();
    const seen: LiveSession[] = [];
    const { titles } = build({ openStopped: () => stopped, emitSystem: async (s) => { seen.push(s); } });
    expect(await titles.suggestFocus("s1", "pc")).toBe(stopped.record);
    expect(seen).toEqual([stopped]);
  });
});

describe("SessionTitles: der kurze Satz aus dem Inhalt nach einer Pause", () => {
  const VORHIN = new Date(Date.UTC(2026, 11, 29, 6, 0)).toISOString();
  const JETZT = new Date(Date.UTC(2026, 11, 29, 9, 0)).toISOString();
  const davor = new Date(Date.UTC(2026, 11, 29, 8, 55)).toISOString();

  const events = (zuletzt: string, zuerst = VORHIN) =>
    [
      { type: "user", ts: zuerst, payload: { text: "Wie lüfte ich richtig?" } },
      { type: "user", ts: zuletzt, payload: { text: "Und im Winter?" } },
      { type: "assistant", ts: JETZT, payload: { text: "Kurze, mehrmalige Stöße statt Dauer kippen." } },
    ] as unknown as NormalizedEvent[];

  const laufend = (record: Record<string, unknown>) => ({ record, aiTitleTried: true, titlePrompt: null }) as unknown as LiveSession;

  const titelbringer = (titel: string) =>
    (async () => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content: titel } }] }) })) as unknown as typeof fetch;

  function bauen(over: Partial<SessionTitlesDeps> = {}) {
    const gemeldet: string[] = [];
    const titel = new SessionTitles({
      titleModel: { url: "http://m", model: "x", fetch: titelbringer("Lüften im Winter") },
      store: { replay: async () => [] } as unknown as EventLog,
      persist: (r) => gemeldet.push(`persist:${r.title}`),
      emitSystem: async (_s, kind, payload) => { gemeldet.push(`${kind}:${String(payload.title)}`); },
      loggerWarn: () => undefined,
      require: () => ({}) as SessionRecord,
      live: () => undefined,
      openStopped: () => undefined,
      chainWork: (_id, work) => work(),
      ...over,
    });
    return { titel, gemeldet };
  }

  it("lässt einen automatisch gesetzten Satz in Ruhe, solange niemand lange weg war", async () => {
    const session = laufend({ id: "s1", title: "Lüften", titleSource: "ai", focus: null, handoverFrom: null });
    const { titel, gemeldet } = bauen({ mayRetitle: () => true });
    titel.maybeTitleWithModel(session, events(JETZT, davor));
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(gemeldet).toEqual([]);
    expect(session.record.title).toBe("Lüften");
  });

  it("gibt der Unterhaltung nach einer halben Stunde Pause einen neuen Satz", async () => {
    const session = laufend({ id: "s1", title: "Lüften", titleSource: "ai", focus: null, handoverFrom: null });
    const { titel, gemeldet } = bauen({ mayRetitle: () => true });
    titel.maybeTitleWithModel(session, events(JETZT));
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(gemeldet).toEqual(["persist:Lüften im Winter", "session.titled:Lüften im Winter"]);
  });

  it("ein von Menschen gesetzter Name wird nie überschrieben", async () => {
    const session = laufend({ id: "s1", title: "Mein Lüftungsplan", titleSource: "user", focus: null, handoverFrom: null });
    const { titel, gemeldet } = bauen({ mayRetitle: () => true });
    titel.maybeTitleWithModel(session, events(JETZT));
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(gemeldet).toEqual([]);
    expect(session.record.title).toBe("Mein Lüftungsplan");
  });
});
