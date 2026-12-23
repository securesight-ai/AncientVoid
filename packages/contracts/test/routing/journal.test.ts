import { describe, expect, it } from "vitest";
import { MAX_EVENT_PAYLOAD_BYTES, RoutingJournalEntry, type RoutingDecision } from "../../src/index.ts";

/**
 * EPIC-P102 T102.1 (ADR-0159): Der Journal-Eintrag einer Entscheidung. Er ist das einzige
 * Dauerhafte am Routing (K7) und muss als JSON unter K5 bleiben (≤ 4096), sonst würde die
 * EventStore ihn als Blob auslagern und `kind` ginge verloren.
 */

const TASK = { class: "easy", risks: [], check: "npm run test:fast", skills: ["write-tests"], classOrigin: "note", escalations: 0 };

const GEROUTET: RoutingDecision = {
  outcome: "routed",
  adapter: "fixture-local",
  model: "fixture/local",
  tier: "L",
  floor: "L",
  reasons: [
    { code: "class_floor", text: "Klasse einfach ⇒ Boden L" },
    { code: "class_origin", text: "Klasse aus dem Vermerk im Epic" },
    { code: "local_first", text: "Lokal zuerst: L ist zulässig und frei" },
  ],
  candidates: [
    { adapter: "fixture-local", model: "fixture/local", tier: "L" },
    { adapter: "fixture-cloud", model: "fixture/cloud-s", tier: "S" },
  ],
  excluded: [
    {
      candidate: { adapter: "fixture-cloud", model: "fixture/cloud-g", tier: "G" },
      reason: { code: "quota_scarce", text: "Kontingent 72 % verbraucht: nur noch Stufe S (Reserve für Planung und Review)" },
    },
    {
      candidate: { adapter: "fixture-other", model: "fixture/other-s", tier: "S" },
      reason: { code: "not_allowlisted", text: "Modell fixture/other-s steht nicht in der Allowlist des Laufs" },
    },
  ],
};

const BLOCKED: RoutingDecision = {
  outcome: "blocked",
  floor: "S",
  reasons: [
    { code: "quota_exhausted", text: "Kontingent 97 % verbraucht: ausgeschlossen bis 2026-12-23T18:00:00.000Z" },
    { code: "measurement_lock", text: "Messserie läuft (p84-kern-a): L gesperrt, damit Messwerte nicht verfälscht werden" },
  ],
  candidates: [],
  excluded: [
    {
      candidate: { adapter: "fixture-local", model: "fixture/local", tier: "L" },
      reason: { code: "measurement_lock", text: "Messserie läuft (p84-kern-a): L gesperrt, damit Messwerte nicht verfälscht werden" },
    },
    {
      candidate: { adapter: "fixture-cloud", model: "fixture/cloud-s", tier: "S" },
      reason: { code: "quota_exhausted", text: "Kontingent 97 % verbraucht: ausgeschlossen bis 2026-12-23T18:00:00.000Z" },
    },
  ],
};

const entry = (decision: RoutingDecision) => ({
  version: 1,
  at: "2026-12-23T12:00:00.000Z",
  scope: { kind: "swarm", id: "0b8e0f4e-6f3c-4a6b-9b1e-2d3c4a5b6c7d", task: "T3" },
  task: TASK,
  decision,
});

describe("Routing-Journal-Eintrag (EPIC-P102 T102.1, ADR-0159)", () => {
  it.each([
    ["geroutet", GEROUTET],
    ["blocked", BLOCKED],
  ] as const)("Eintrag einer realistischen Entscheidung (%s) bleibt unter K5", (_name, decision) => {
    const json = JSON.stringify(RoutingJournalEntry.parse(entry(decision)));
    expect(json.length).toBeLessThanOrEqual(MAX_EVENT_PAYLOAD_BYTES);
    // K5 zählt Byte: Umlaute und „⇒“ sind in UTF-8 länger als ein Zeichen.
    expect(Buffer.byteLength(json, "utf8")).toBeLessThanOrEqual(MAX_EVENT_PAYLOAD_BYTES);
  });

  it("trägt Version, Zeitpunkt, Bezug, Aufgabe und Entscheidung — und nichts Unbekanntes", () => {
    expect(RoutingJournalEntry.parse(entry(GEROUTET))).toEqual(entry(GEROUTET));
    expect(RoutingJournalEntry.safeParse({ ...entry(GEROUTET), version: 2 }).success).toBe(false);
    expect(RoutingJournalEntry.safeParse({ ...entry(GEROUTET), modus: "auto" }).success).toBe(false);
    // Ein Bezug ohne Aufgabenkennung (ralph-Zeile, Einzelnachricht) ist ausdrücklich null, nie fehlend.
    expect(RoutingJournalEntry.safeParse({ ...entry(GEROUTET), scope: { kind: "swarm" } }).success).toBe(false);
    expect(RoutingJournalEntry.parse({ ...entry(GEROUTET), scope: { kind: "loop", id: "epic-102", task: null } }).scope.task).toBeNull();
  });

  it("eine Entscheidung braucht immer einen Grund — auch ohne Kandidaten", () => {
    expect(RoutingJournalEntry.safeParse(entry({ ...BLOCKED, reasons: [] })).success).toBe(false);
  });
});
