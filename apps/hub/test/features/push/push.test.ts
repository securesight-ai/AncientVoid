import { describe, expect, it } from "vitest";
import { inQuietHours, pushHostAllowed, type HubNotification } from "@ancientvoid/contracts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { SettingsStore } from "../../../src/features/sessions/infrastructure/settings-store.ts";
import { renderServerMessage } from "../../../src/features/notifications/application/api.ts";
import { createPushFeature, type PushSender } from "../../../src/features/push/index.ts";
import { webPushSender } from "../../../src/features/push/infrastructure/web-push.sender.ts";
import { pushConfig } from "../../../src/features/push/infrastructure/config.ts";

const sub = (endpoint = "https://fcm.googleapis.com/fcm/send/abc") => ({ endpoint, keys: { p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM", auth: "tBHItJI5svbpez7KI4CCXg" } });
const note = (id: number, kind: string): HubNotification => ({ id, sessionId: "s1", level: "warning", title: "Freigabe nötig", detail: "rm -rf dist", kind, createdAt: "x" });

function setup(opts: { status?: number; now?: Date; statuses?: number[]; preferredHosts?: string[] } = {}) {
  const db = new HubDatabase(":memory:");
  const sent: { endpoint: string; payload: string }[] = [];
  const sender: PushSender = async (s, payload) => {
    sent.push({ endpoint: s.endpoint, payload });
    return { statusCode: opts.statuses?.shift() ?? opts.status ?? 201 };
  };
  const push = createPushFeature({ db, settings: new SettingsStore(db), sender, renderMessage: renderServerMessage,
    options: { retryDelaysMs: [0, 0], hostId: "workstation", preferredHosts: opts.preferredHosts ?? [], ...(opts.now ? { now: () => opts.now! } : {}) } });
  return { db, push, sent };
}

describe("Web Push (T8.3, ADR-0026)", () => {
  it("production sender reaches web-push VAPID validation without network access", async () => {
    await expect(webPushSender(sub(), "{}", { subject: "invalid-subject", publicKey: "", privateKey: "" })).rejects.toThrow("Vapid subject is not a valid URL");
  });

  it("off by default — nothing leaves the hub; turning it on makes a VAPID key", async () => {
    const { push, sent } = setup();
    expect(push.enabled()).toBe(false);
    expect(push.subscribe(sub(), "pixel")).toMatchObject({ ok: false });
    expect(await push.notify(note(1, "tool.permission_requested"))).toBe(0);
    push.setEnabled(true);
    expect(push.publicKey()).toMatch(/^[A-Za-z0-9_-]{80,}$/);
    expect(sent).toHaveLength(0);
  });

  it("only known push services — no requests to internal addresses", () => {
    const { push } = setup();
    push.setEnabled(true);
    for (const bad of ["http://fcm.googleapis.com/x", "https://127.0.0.1/x", "https://evil.example/x", "https://fcm.googleapis.com.evil.example/x"]) expect(push.subscribe(sub(bad), "pixel"), bad).toMatchObject({ ok: false });
    expect(pushHostAllowed("https://db5p.notify.windows.com/w/?token=1")).toBe(true);
    expect(push.subscribe(sub(), "pixel")).toEqual({ ok: true });
  });

  it("ein Abo über die Vorrang-Adresse verdrängt die anderen Wege", async () => {
    const { push, sent } = setup({ preferredHosts: ["hub.netbird.example"] });
    push.setEnabled(true);
    push.subscribe(sub("https://fcm.googleapis.com/fcm/send/alt"), "pixel");
    push.subscribe(sub("https://fcm.googleapis.com/fcm/send/andere"), "pixel", "hub.tailnet.example");
    expect(await push.notify(note(1, "tool.permission_requested"))).toBe(2);
    push.subscribe(sub("https://fcm.googleapis.com/fcm/send/vorrang"), "pixel", "hub.netbird.example:7443");
    sent.length = 0;
    expect(await push.notify(note(2, "tool.permission_requested"))).toBe(1);
    expect(sent.map((s) => s.endpoint)).toEqual(["https://fcm.googleapis.com/fcm/send/vorrang"]);
  });

  it("one push per notification and device, payload ohne Prosadaten; turn ends only when asked", async () => {
    const { push, sent } = setup();
    push.setEnabled(true);
    push.subscribe(sub(), "pixel");
    expect(await push.notify(note(1, "tool.permission_requested"))).toBe(1);
    expect(await push.notify(note(1, "tool.permission_requested"))).toBe(0);
    expect(JSON.parse(sent[0]!.payload)).toEqual({ id: 1, category: "approval", sessionId: "s1", hostId: "workstation", title: "AncientVoid — Freigabe nötig", body: "Eine Session wartet auf deine Entscheidung." });
    expect(sent[0]!.payload).not.toContain("rm -rf");
    expect(await push.notify(note(2, "session.turn_end"))).toBe(0);
    expect(await push.notify(note(3, "session.applied"))).toBe(0);
    push.subscribe({ ...sub(), done: true }, "pixel");
    expect(await push.notify(note(4, "session.turn_end"))).toBe(1);
    // ADR-0015 Nachtrag: ein abgebrochener Zug ist ein Fehler — kein „done“.
    expect(await push.notify(note(6, "session.turn_failed"))).toBe(1);
    expect(push.list("pixel")[0]).toMatchObject({ service: "fcm.googleapis.com", mine: true, lastError: null });
    expect(push.list("pixel")[0]!.lastOkAt).not.toBeNull();
  });

  it("eine Chat-Antwort meldet sich in Alltagssprache und führt in den Chat, ohne Inhalt oder Projektnamen (sim/P0083)", async () => {
    const { push, sent } = setup();
    push.setEnabled(true);
    push.subscribe({ ...sub(), done: true }, "pixel");
    push.subscribe({ ...sub("https://fcm.googleapis.com/fcm/send/en"), done: true, locale: "en" }, "phone");
    const turnEnd = { ...note(1, "session.turn_end"), messageKey: "notification.turn_end", params: { project: "ancientvoid-chat", adapter: "freehand" } } as HubNotification;
    await push.notify(turnEnd, { chat: true });
    const [de, en] = ["abc", "en"].map((e) => JSON.parse(sent.find((s) => s.endpoint.endsWith(`/${e}`))!.payload));
    expect(de).toMatchObject({ category: "done", sessionId: "s1", view: "chat", title: "Deine Antwort ist da" });
    expect(en).toMatchObject({ view: "chat", title: "Your answer is ready" });
    expect(JSON.stringify([de, en])).not.toMatch(/ancientvoid-chat|freehand/);
    await push.notify({ ...turnEnd, id: 2 });
    expect(JSON.parse(sent.at(-1)!.payload)).not.toHaveProperty("view");
    for (const [i, kind] of ["provider.error", "tool.permission_requested"].entries()) {
      await push.notify(note(3 + i, kind), { chat: true });
      const p = JSON.parse(sent.at(-1)!.payload);
      expect(p.view).toBe("chat");
      expect(p.title).not.toMatch(/push\.|AncientVoid|Session/);
    }
  });

  it("transient push-service failures are retried; a rejection is not", async () => {
    const flaky = setup({ statuses: [503, 429, 201] });
    flaky.push.setEnabled(true);
    flaky.push.subscribe(sub(), "pixel");
    expect(await flaky.push.notify(note(1, "tool.permission_requested"))).toBe(1);
    expect(flaky.sent).toHaveLength(3);
    expect(flaky.push.list("pixel")[0]!.lastError).toBeNull();

    const rejected = setup({ status: 403 });
    rejected.push.setEnabled(true);
    rejected.push.subscribe(sub(), "pixel");
    expect(await rejected.push.notify(note(1, "tool.permission_requested"))).toBe(0);
    expect(rejected.sent).toHaveLength(1);
  });

  it("der Absender ist ohne Einstellung eine echte https-Adresse — Apple weist localhost mit 403 BadJwtToken ab", async () => {
    const subjects: string[] = [];
    const db = new HubDatabase(":memory:");
    const push = createPushFeature({ db, settings: new SettingsStore(db), renderMessage: renderServerMessage, options: {},
      sender: async (_s, _p, vapid) => { subjects.push(vapid.subject); return { statusCode: 201 }; } });
    push.setEnabled(true);
    push.subscribe(sub("https://web.push.apple.com/abc"), "iphone");
    await push.notify(note(1, "tool.permission_requested"));
    const configured = pushConfig.push.parse(undefined).subject;
    expect(subjects).toEqual([configured]);
    expect(new URL(configured).protocol).toBe("https:");
    expect(new URL(configured).hostname).toContain(".");
  });

  it("der Grund einer Ablehnung steht im Zustellstatus — nur ein Kennwort, nie eine fremde Fehlerseite", async () => {
    const refusedWith = async (body: unknown) => {
      const db = new HubDatabase(":memory:");
      const push = createPushFeature({ db, settings: new SettingsStore(db), renderMessage: renderServerMessage, options: { retryDelaysMs: [] },
        sender: async () => { throw Object.assign(new Error("Received unexpected response code"), { statusCode: 403, body }); } });
      push.setEnabled(true);
      push.subscribe(sub("https://web.push.apple.com/abc"), "iphone");
      await push.notify(note(1, "tool.permission_requested"));
      return push.list("iphone")[0]!.lastError;
    };
    expect(await refusedWith('{"reason":"BadJwtToken"}')).toBe("Push-Dienst antwortete 403 (BadJwtToken)");
    for (const body of ["<html>Forbidden</html>", '{"reason":"<b>x</b>"}', '{"reason":7}', "null", undefined]) expect(await refusedWith(body), String(body)).toBe("Push-Dienst antwortete 403");
  });

  it("ein hängender Push-Dienst hält die Meldung an andere Geräte nicht auf", async () => {
    const db = new HubDatabase(":memory:");
    const arrived: string[] = [];
    let release!: () => void;
    const stuck = new Promise<void>((resolve) => (release = resolve));
    const push = createPushFeature({ db, settings: new SettingsStore(db), renderMessage: renderServerMessage, options: { retryDelaysMs: [] },
      sender: async (s) => {
        if (s.endpoint.includes("apple")) await stuck;
        arrived.push(new URL(s.endpoint).hostname);
        return { statusCode: 201 };
      } });
    push.setEnabled(true);
    push.subscribe(sub("https://web.push.apple.com/abc"), "iphone");
    push.subscribe(sub(), "pixel");
    const sent = push.notify(note(1, "tool.permission_requested"));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(arrived).toEqual(["fcm.googleapis.com"]);
    release();
    expect(await sent).toBe(2);
  });

  it("quiet hours hold pushes; the inbox keeps them", async () => {
    const at = new Date("2026-09-24T21:30:00Z"); // 23:30 in CEST
    const { push, sent } = setup({ now: at });
    push.setEnabled(true);
    push.subscribe({ ...sub(), quiet: { from: 22 * 60, to: 7 * 60, tzOffsetMinutes: -120 } }, "pixel");
    expect(await push.notify(note(5, "provider.error"))).toBe(0);
    expect(sent).toHaveLength(0);
    expect(inQuietHours({ from: 22 * 60, to: 7 * 60, tzOffsetMinutes: -120 }, new Date("2026-09-24T08:00:00Z"))).toBe(false);
    expect(inQuietHours({ from: 13 * 60, to: 14 * 60, tzOffsetMinutes: 0 }, new Date("2026-09-24T13:30:00Z"))).toBe(true);
  });

  it("a gone subscription (410) is marked, visible, and not used again", async () => {
    const { push, sent } = setup({ status: 410 });
    push.setEnabled(true);
    push.subscribe(sub(), "pixel");
    expect(await push.notify(note(6, "provider.error"))).toBe(0);
    expect(push.list(null)[0]).toMatchObject({ gone: true, lastError: expect.stringContaining("Abo erloschen") });
    await push.notify(note(7, "provider.error"));
    expect(sent).toHaveLength(1);
  });

  it("a rotated subscription replaces the old one", () => {
    const { push } = setup();
    push.setEnabled(true);
    push.subscribe(sub("https://fcm.googleapis.com/fcm/send/old"), "pixel");
    push.subscribe({ ...sub("https://fcm.googleapis.com/fcm/send/new"), oldEndpoint: "https://fcm.googleapis.com/fcm/send/old" }, "pixel");
    expect(push.list("pixel")).toHaveLength(1);
  });
});

// EPIC-P61 T61.7 / ADR-0101: Der Hub rendert Push-Texte selbst — nach der
// Sprache des Abos. Deutsche Abos behalten die bisherigen Worte unverändert.
describe("EPIC-P61 T61.7: Push-Texte nach Sprache des Abos", () => {
  const subL = (locale?: "de" | "en") => ({ endpoint: "https://fcm.googleapis.com/fcm/send/xyz", keys: { p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM", auth: "tBHItJI5svbpez7KI4CCXg" }, ...(locale ? { locale } : {}) });
  const noteKeyed = (id: number): HubNotification => ({ id, sessionId: "s1", level: "error", title: "galaxy · acp: Start fehlgeschlagen", detail: "boom", kind: "session.start_failed", messageKey: "notification.start_failed", params: { project: "galaxy", adapter: "acp" }, createdAt: "x" });

  it("Abo mit locale en: Titel und Body englisch; Abo ohne locale bleibt deutsch", async () => {
    const { push, sent } = setup();
    push.setEnabled(true);
    expect(push.subscribe(subL("en"), "pixel")).toMatchObject({ ok: true });
    expect(push.subscribe({ ...subL(), endpoint: "https://fcm.googleapis.com/fcm/send/xyz2" }, "pixel2")).toMatchObject({ ok: true });
    expect(await push.notify(noteKeyed(1))).toBe(2);
    const en = sent.find((s) => s.endpoint.endsWith("xyz"))!;
    const de = sent.find((s) => !s.endpoint.endsWith("xyz"))!;
    expect(JSON.parse(en.payload)).toMatchObject({ title: "galaxy · acp: start failed", body: "Something went wrong in a session." });
    expect(JSON.parse(de.payload)).toMatchObject({ title: "galaxy · acp: Start fehlgeschlagen", body: "In einer Session ist etwas schiefgegangen." });
    expect(en.payload).not.toContain("boom"); // ADR-0026: Prosadaten bleiben aus der Lockscreen-Payload
  });

  it("die Abo-Sprache steht im View und überlebt einen Neustart des Dienstes (K7)", () => {
    const { db, push } = setup();
    push.setEnabled(true);
    push.subscribe({ ...subL("en"), endpoint: "https://fcm.googleapis.com/fcm/send/abc" }, "pixel");
    expect(push.list("pixel")[0]).toMatchObject({ locale: "en" });
    const again = createPushFeature({
      db, settings: new SettingsStore(db), sender: async () => ({ statusCode: 201 }),
      renderMessage: renderServerMessage, options: {},
    });
    expect(again.list("pixel")[0]).toMatchObject({ locale: "en" });
  });
});
