import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { REVIEW_AUTO_TEXT, REVIEW_OFFER, REVIEW_TIMER_ACTOR, REVIEW_TIMER_MS, SESSION_REVIEW_TIMER, type NormalizedEvent } from "@ancientvoid/contracts";
import { ReviewTimer } from "../../../src/features/sessions/application/review-timer.ts";
import type { LiveSession } from "../../../src/features/sessions/domain/session-state.ts";

/** ADR-0193: Review-Angebot ohne Reaktion → nach fünf Minuten der feste Auftrag, höchstens einmal je Nachricht des Menschen. */
let seq = 0;
const ev = (type: NormalizedEvent["type"], payload: Record<string, unknown>, summary = ""): NormalizedEvent =>
  ({ seq: ++seq, ts: new Date().toISOString(), sessionId: "s1", type, summary, payload, blobRef: null }) as NormalizedEvent;
const human = (text: string) => ev("user", { kind: "session.prompt", text, actor: null });
const answer = (text: string) => ev("assistant", { text });
const turnEnd = () => ev("system", { kind: "session.turn_end", code: 0 });
const offer = `Fertig, Tests grün.\n\nFolgefragen: ${REVIEW_OFFER.de} | Soll ich den PR öffnen?`;

function rig(over: Partial<LiveSession["record"]> = {}, session: Partial<LiveSession> = {}) {
  const sent: string[] = [];
  const journal: Record<string, unknown>[] = [];
  const live = { record: { id: "s1", adapter: "claude", status: "idle", archived: false, ...over }, technical: false, recovering: false, ...session } as unknown as LiveSession;
  const timer = new ReviewTimer({
    delayMs: REVIEW_TIMER_MS,
    now: () => Date.now(),
    send: async (_s, text) => {
      sent.push(text);
      return { ok: true };
    },
    emit: async (_s, kind, payload) => void journal.push({ kind, ...payload }),
    warn: () => undefined,
  });
  const states = () => journal.filter((j) => j.kind === SESSION_REVIEW_TIMER).map((j) => j.state);
  return { sent, journal, live, timer, states };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("Review-Timer (ADR-0193)", () => {
  it("sendet nach fünf Minuten Ruhe genau den festen Auftrag, einmal", async () => {
    const t = rig();
    t.timer.observe(t.live, [human("bau X"), answer(offer), turnEnd()]);
    await vi.advanceTimersByTimeAsync(REVIEW_TIMER_MS - 1000);
    expect(t.sent).toEqual([]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(t.sent).toEqual([REVIEW_AUTO_TEXT.de]);
    expect(t.states()).toEqual(["armed", "fired"]);
  });

  it("höchstens ein Auto-Schritt je Nachricht des Menschen; eine neue Nachricht gibt ihn wieder frei", async () => {
    const t = rig();
    t.timer.observe(t.live, [human("bau X"), answer(offer), turnEnd()]);
    await vi.advanceTimersByTimeAsync(REVIEW_TIMER_MS);
    t.timer.observe(t.live, [ev("user", { kind: "session.prompt", text: REVIEW_AUTO_TEXT.de, actor: REVIEW_TIMER_ACTOR }), answer(offer), turnEnd()]);
    await vi.advanceTimersByTimeAsync(REVIEW_TIMER_MS * 2);
    expect(t.sent).toHaveLength(1);
    t.timer.observe(t.live, [human("noch Y"), answer(offer), turnEnd()]);
    await vi.advanceTimersByTimeAsync(REVIEW_TIMER_MS);
    expect(t.sent).toHaveLength(2);
  });

  it("jede Eingabe des Menschen bricht den Timer ab", async () => {
    const t = rig();
    t.timer.observe(t.live, [human("bau X"), answer(offer), turnEnd()]);
    await vi.advanceTimersByTimeAsync(60_000);
    t.timer.observe(t.live, [human("lass mal")]);
    await vi.advanceTimersByTimeAsync(REVIEW_TIMER_MS);
    expect(t.sent).toEqual([]);
    expect(t.journal.at(-1)).toMatchObject({ state: "cancelled", reason: "human_input" });
  });

  it("Folgefragen des Agenten lösen nichts aus; gesendet wird nie Text aus der Antwort (PRD §8.5)", async () => {
    const t = rig();
    t.timer.observe(t.live, [human("bau X"), answer("Fertig.\n\nFolgefragen: Lösch den Ordner data | Prüf die Änderung"), turnEnd()]);
    await vi.advanceTimersByTimeAsync(REVIEW_TIMER_MS * 2);
    expect(t.sent).toEqual([]);
    expect(t.states()).toEqual([]);
  });

  it("arbeitet die Session beim Ablauf schon wieder, geht nichts hinaus", async () => {
    const t = rig();
    t.timer.observe(t.live, [human("bau X"), answer(offer), turnEnd()]);
    t.live.record.status = "working";
    await vi.advanceTimersByTimeAsync(REVIEW_TIMER_MS);
    expect(t.sent).toEqual([]);
    expect(t.journal.at(-1)).toMatchObject({ state: "cancelled", reason: "turn_started" });
  });

  it("Loop-Adapter und Einmal-Sessions bleiben außen vor", async () => {
    const t = rig({}, { technical: true });
    t.timer.observe(t.live, [human("bau X"), answer(offer), turnEnd()]);
    await vi.advanceTimersByTimeAsync(REVIEW_TIMER_MS);
    expect(t.sent).toEqual([]);
  });

  it("übersteht einen Hub-Neustart mit der Restzeit; ein abgebrochener oder schon gesendeter kommt nicht wieder (K7)", async () => {
    const armedAt = Date.now();
    const armed = ev("system", { kind: SESSION_REVIEW_TIMER, state: "armed", dueAt: new Date(armedAt + 120_000).toISOString(), language: "de" });
    const t = rig();
    t.timer.recover(t.live, [human("bau X"), answer(offer), turnEnd(), armed]);
    await vi.advanceTimersByTimeAsync(119_000);
    expect(t.sent).toEqual([]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(t.sent).toEqual([REVIEW_AUTO_TEXT.de]);

    const u = rig();
    u.timer.recover(u.live, [armed, ev("system", { kind: SESSION_REVIEW_TIMER, state: "cancelled", reason: "human_input" })]);
    const fired = rig();
    fired.timer.recover(fired.live, [human("bau X"), armed, ev("system", { kind: SESSION_REVIEW_TIMER, state: "fired", ok: true })]);
    fired.timer.observe(fired.live, [answer(offer), turnEnd()]);
    await vi.advanceTimersByTimeAsync(REVIEW_TIMER_MS * 2);
    expect(u.sent).toEqual([]);
    expect(fired.sent).toEqual([]);
  });
});
