import { describe, expect, it } from "vitest";
import { NormalizedEvent, SessionRecord, type SkillOrAgent } from "@ancientvoid/contracts";
import { SCAN_SESSIONS, createSuggestions, type SuggestionsDeps } from "../../../src/features/skills/application/suggestions.ts";
import { redactSecrets } from "../../../src/features/sessions/domain/handover.ts";
import { suggestionId } from "../../../src/features/skills/infrastructure/suggestion-ids.ts";

const PROJECT = "/proj/a";
const at = (minutes: number) => new Date(Date.parse("2026-12-20T10:00:00.000Z") + minutes * 60_000).toISOString();
const LINT_TEST = ["npm run lint", "npm test"];

function record(id: string, project: string, minutes: number) {
  return SessionRecord.parse({
    id,
    adapter: "pi",
    project,
    worktreeSha: null,
    model: null,
    status: "idle",
    createdAt: at(minutes),
    adapterVersion: "0",
    updatedAt: at(minutes),
    budgetUsd: null,
  });
}

/** Jede Session beginnt mit ihrer Gründung, dann Aufruf und Ergebnis je Befehl. */
function journal(sessionId: string, commands: string[]) {
  return [
    NormalizedEvent.parse({ seq: 0, ts: at(0), sessionId, type: "system", summary: "created", payload: { kind: "session.created", adapter: "pi", project: PROJECT } }),
    ...commands.flatMap((command, i) => [
      NormalizedEvent.parse({ seq: 2 * i + 1, ts: at(i), sessionId, type: "tool_use", summary: "tool_use", payload: { id: `c${i}`, name: "Bash", input: { command } } }),
      NormalizedEvent.parse({ seq: 2 * i + 2, ts: at(i), sessionId, type: "tool_result", summary: "tool_result", payload: { toolUseId: `c${i}`, content: "ok" } }),
    ]),
  ];
}

/** Ein Hub mit Speicher: `stored` überlebt einen Neustart, `read` führt, welche Journale gelesen wurden. */
function welt(sessions: SessionRecord[], journals: Map<string, ReturnType<typeof journal>>, skills: SkillOrAgent[] = []) {
  const stored = new Map<string, string>();
  const read: string[] = [];
  const deps = (): SuggestionsDeps => ({
    skillsFor: async () => skills,
    sessions: () => sessions,
    events: async (id) => {
      read.push(id);
      return journals.get(id) ?? [];
    },
    settings: {
      get: (key) => stored.get(key) ?? null,
      set: (key, value) => void stored.set(key, value),
    },
    redact: redactSecrets,
    idOf: suggestionId,
  });
  return { stored, read, deps };
}

const zweimalGelaufen = (skills: SkillOrAgent[] = []) =>
  welt(
    [record("s1", PROJECT, 1), record("s2", PROJECT, 2)],
    new Map([
      ["s1", journal("s1", [...LINT_TEST, ...LINT_TEST])],
      ["s2", journal("s2", ["git status", ...LINT_TEST])],
    ]),
    skills,
  );

describe("Skill-Vorschläge je Projekt (EPIC-P114 T114.8)", () => {
  it("schlägt eine Folge vor, die in zwei Sessions dreimal lief: Schritte, Treffer, Sessions, Skriptname, jüngste Zeit", async () => {
    const view = await createSuggestions(zweimalGelaufen().deps()).suggestionsFor(PROJECT);
    expect(view).toEqual({
      project: PROJECT,
      scannedSessions: 2,
      suggestions: [{ id: expect.stringMatching(/^[0-9a-f]{64}$/), commands: LINT_TEST, hits: 3, sessions: 2, lastSeenAt: at(3), scriptName: "scripts/npm-run.mjs", action: "create", skill: null }],
    });
  });

  it("wertet nur Sessions dieses Projekts aus und liest die Journale innerhalb einer Minute nicht erneut", async () => {
    const w = welt(
      [record("s1", PROJECT, 1), record("x1", "/proj/b", 2), record("x2", "/proj/b", 3)],
      new Map([
        ["s1", journal("s1", LINT_TEST)],
        ["x1", journal("x1", LINT_TEST)],
        ["x2", journal("x2", LINT_TEST)],
      ]),
    );
    const suggestions = createSuggestions(w.deps());
    expect(await suggestions.suggestionsFor(PROJECT)).toEqual({ project: PROJECT, scannedSessions: 1, suggestions: [] });
    await suggestions.suggestionsFor(PROJECT);
    expect(w.read).toEqual(["s1"]);
  });

  it("AC-P114-7: ein Geheimnis im wiederholten Befehl erreicht weder die Antwort noch den Speicher (Kanarienwert)", async () => {
    const canary = "Kanarienwert-9f3c1a7e5b2d";
    const deploy = `deploy --token=${canary}`;
    const w = welt(
      [record("s1", PROJECT, 1), record("s2", PROJECT, 2)],
      new Map([
        ["s1", journal("s1", [deploy, "npm test", deploy, "npm test"])],
        ["s2", journal("s2", [deploy, "npm test"])],
      ]),
    );
    const suggestions = createSuggestions(w.deps());
    const view = await suggestions.suggestionsFor(PROJECT);
    expect(view.suggestions).toHaveLength(1);
    expect(view.suggestions[0]!.commands[0]).toBe("deploy --token=[entfernt]");
    expect(JSON.stringify(view)).not.toContain(canary);
    expect(suggestions.dismiss(PROJECT, view.suggestions[0]!.id)).toBe(true);
    expect([...w.stored.values()].join("\n")).not.toContain(canary);
    expect([...w.stored.values()].join("\n")).toContain(view.suggestions[0]!.id);
  });

  it("AC-P114-8: eine abgelehnte Folge bleibt weg — sofort und nach einem Neustart aus demselben Speicher", async () => {
    const w = zweimalGelaufen();
    const first = createSuggestions(w.deps());
    const { suggestions } = await first.suggestionsFor(PROJECT);
    expect(suggestions).toHaveLength(1);
    expect(first.dismiss(PROJECT, suggestions[0]!.id)).toBe(true);
    expect((await first.suggestionsFor(PROJECT)).suggestions).toEqual([]);

    const restarted = createSuggestions(w.deps());
    expect((await restarted.suggestionsFor(PROJECT)).suggestions).toEqual([]);
    expect(JSON.parse(w.stored.get("skills.dismissedSuggestions") ?? "null")).toEqual({ [PROJECT]: { [suggestions[0]!.id]: expect.any(String) } });
  });

  it("passt ein vorhandener Skill nach Name oder Beschreibung, heißt die Aktion Ergänzen", async () => {
    const w = zweimalGelaufen([{ kind: "skill", name: "npm-lint-test", description: "Lint und Tests laufen lassen" }]);
    const { suggestions } = await createSuggestions(w.deps()).suggestionsFor(PROJECT);
    expect(suggestions[0]).toMatchObject({ action: "extend", skill: "npm-lint-test" });
  });

  it("ohne Einstellungsspeicher: Vorschläge ja, Ablehnen nein", async () => {
    const w = zweimalGelaufen();
    const suggestions = createSuggestions({ ...w.deps(), settings: null });
    expect((await suggestions.suggestionsFor(PROJECT)).suggestions).toHaveLength(1);
    expect(suggestions.dismiss(PROJECT, "0".repeat(64))).toBe(false);
    expect(w.stored.size).toBe(0);
  });

  it("wertet nur die jüngsten Sessions aus", async () => {
    const count = SCAN_SESSIONS + 2;
    const sessions = Array.from({ length: count }, (_, i) => record(`s${String(i).padStart(2, "0")}`, PROJECT, i));
    const w = welt(sessions, new Map(sessions.map((s) => [s.id, journal(s.id, [])])));
    const view = await createSuggestions(w.deps()).suggestionsFor(PROJECT);
    expect(view.scannedSessions).toBe(SCAN_SESSIONS);
    expect(w.read).toHaveLength(SCAN_SESSIONS);
    expect(w.read).not.toContain("s00");
  });
});
