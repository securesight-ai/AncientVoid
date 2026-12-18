import { describe, expect, it } from "vitest";
import type { NormalizedEvent } from "../../../src/shared/session/ws.ts";
import { turnsOf, type ChatItem, type TurnModelMark } from "../../../src/features/session/domain/turns.ts";

/**
 * EPIC-P117 T117.6 / ADR-0155 §2 — die Kennzeichnung der Einmalwahl am eigenen Prompt. Eine Wahl ist
 * kein Beleg für das verwendete Modell: „mit <Modell>“ steht erst mit dem Echo `session.steer.model`;
 * blieb das Echo aus, obwohl gewählt war, bleibt die Wahl sichtbar „unbestätigt“.
 */
function ereignis(partial: Partial<NormalizedEvent> & Pick<NormalizedEvent, "seq" | "type">): NormalizedEvent {
  return { seq: 0, ts: "2026-12-17T12:00:00.000Z", sessionId: "s", summary: "", payload: {}, blobRef: null, ...partial };
}

const prompt = (seq: number, text: string) => ereignis({ seq, type: "user", summary: text.slice(0, 200), payload: { kind: "session.prompt", text, actor: "e2e" } });
const antwort = (seq: number, text: string) => ereignis({ seq, type: "assistant", summary: text, payload: { text } });
const zugende = (seq: number) => ereignis({ seq, type: "system", summary: "session.turn_end", payload: { kind: "session.turn_end", code: 0 } });
const absicht = (seq: number, model: string) => ereignis({ seq, type: "system", summary: "session.turn_model", payload: { kind: "session.turn_model", inputId: "i", model } });
const echo = (seq: number, extra: Record<string, unknown>) =>
  ereignis({ seq, type: "system", summary: "session.steer", payload: { kind: "session.steer", steerKind: "prompt", ok: true, actor: "e2e", ...extra } });

/** Die Einmalwahl eines Zugs — `undefined` heißt: der Prompt trägt keine. */
function wahl(items: ChatItem[], seq: number): TurnModelMark | undefined {
  const item = items.find((candidate) => candidate.kind === "event" && candidate.event.seq === seq);
  return item?.kind === "event" ? item.turnModel : undefined;
}

describe("turnsOf — die Einmalwahl am eigenen Prompt (EPIC-P117 T117.6, ADR-0155 §2)", () => {
  it("das Echo mit Modell kennzeichnet den Zug; der nächste reguläre Zug trägt nichts", () => {
    const items = turnsOf(
      [prompt(3, "Hallo"), echo(4, {}), antwort(5, "A"), zugende(6), prompt(13, "Frage an B"), absicht(14, "sonnet"), echo(21, { model: "sonnet" }), antwort(23, "B"), zugende(27), prompt(28, "weiter"), echo(30, {}), antwort(32, "A")],
      true,
    );
    expect(wahl(items, 3)).toBeUndefined();
    expect(wahl(items, 13)).toEqual({ state: "applied", model: "sonnet" });
    expect(wahl(items, 28)).toBeUndefined();
    // Die Systemzeilen der Wahl stehen nicht im Chat.
    expect(items.filter((item) => item.kind === "event" && item.event.type === "system")).toHaveLength(0);
  });

  it("Absicht journaliert, Echo ohne Modell: die Wahl bleibt sichtbar unbestätigt", () => {
    const items = turnsOf([prompt(13, "Frage an B"), absicht(14, "sonnet"), echo(21, {}), antwort(23, "B")], true);
    expect(wahl(items, 13)).toEqual({ state: "unconfirmed" });
  });

  it("ein Hub, der die Wahl nie kannte: die Wahl dieses Geräts macht das fehlende Echo sichtbar", () => {
    const strom = [prompt(3, "Nochmal"), echo(4, {}), antwort(5, "A"), zugende(6), prompt(13, "Nochmal"), echo(14, {}), antwort(15, "B")];
    // Wortgleich nach `afterSeq` — der frühere Prompt mit demselben Text bleibt unbezeichnet.
    const items = turnsOf(strom, true, { model: "sonnet", text: "Nochmal", afterSeq: 6 });
    expect(wahl(items, 3)).toBeUndefined();
    expect(wahl(items, 13)).toEqual({ state: "unconfirmed" });
    // Vor dem Abgehen (Seq 2) wäre der erste Prompt der gemeinte gewesen.
    expect(wahl(turnsOf(strom, true, { model: "sonnet", text: "Nochmal", afterSeq: 2 }), 3)).toEqual({ state: "unconfirmed" });
  });

  it("die Wahl dieses Geräts, vom Hub doch gemeldet: angewendet", () => {
    const items = turnsOf([prompt(13, "Frage an B"), echo(14, { model: "sonnet" })], true, { model: "sonnet", text: "Frage an B", afterSeq: 6 });
    expect(wahl(items, 13)).toEqual({ state: "applied", model: "sonnet" });
  });

  it("ein abgelehnter Zug trägt keine Kennzeichnung — die Ablehnung bleibt als Zeile sichtbar", () => {
    const items = turnsOf(
      [prompt(13, "Frage an B"), absicht(14, "sonnet"), ereignis({ seq: 15, type: "system", summary: "Stopp fehlgeschlagen", payload: { kind: "session.steer", steerKind: "prompt", ok: false, actor: "e2e", model: "sonnet", detail: "Stopp fehlgeschlagen — nichts wurde gesendet" } })],
      true,
    );
    expect(wahl(items, 13)).toBeUndefined();
    expect(items.some((item) => item.kind === "event" && item.event.payload.ok === false)).toBe(true);
  });
});
