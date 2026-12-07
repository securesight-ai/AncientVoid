import { describe, expect, it } from "vitest";
import { KIOSK_COMMAND_PHRASES, parseKioskCommand } from "../../src/commands/kiosk-grammar.ts";

describe("deterministic kiosk command grammar", () => {
  it.each([
    ["de", "Stoppe die Session Logo", "session.stop", { session: "Logo" }],
    ["en", "stop the Logo session", "session.stop", { session: "Logo" }],
    ["de", "Starte eine Session im Projekt Meine App.", "session.create", { project: "Meine App" }],
    ["en", "answer Logo with option 2", "session.answer", { session: "Logo", option: "2" }],
    ["de", "Welche Sessions laufen?", "sessions.summary", {}],
    ["en", "what approvals are pending?", "approvals.pending", {}],
    ["de", "leiser", "player.volumeDown", {}],
    ["en", "next track", "player.next", {}],
  ] as const)("parses %s %s", (lang, input, operation, slots) => {
    expect(parseKioskCommand(input, lang)).toEqual({ operation, slots });
  });

  it.each([
    ["de", "stoppt die Session Logo gleich?"],
    ["en", "stop the Logo session?"],
    ["en", "do not stop the Logo session"],
    ["de", "stoppe die Session Logo nicht"],
    ["de", "„Stoppe die Session Logo“"],
    ["en", "the agent said stop the Logo session"],
    ["en", "approve the pending action"],
    ["en", "run rm -rf"],
    ["de", "antworte Logo mit bitte räum auf"],
    ["de", "stop the Logo session"],
  ] as const)("refuses %s %s", (lang, input) => {
    expect(parseKioskCommand(input, lang)).toBeNull();
  });

  it("uses the same advertised phrase data the matcher consumes", () => {
    for (const [operation, languages] of Object.entries(KIOSK_COMMAND_PHRASES)) {
      for (const lang of ["de", "en"] as const) {
        expect(languages[lang].length).toBeGreaterThan(0);
        for (const phrase of languages[lang]) {
          const sample = phrase.replace("{session}", "Logo").replace("{project}", "Werkstatt").replace("{option}", "2");
          expect(parseKioskCommand(sample, lang)?.operation).toBe(operation);
        }
      }
    }
  });
});
