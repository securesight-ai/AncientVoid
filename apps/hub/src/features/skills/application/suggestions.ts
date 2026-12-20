/**
 * EPIC-P114 T114.8 — Skill-Vorschläge je Projekt. Sie entstehen aus den Journalen und sind jederzeit
 * neu berechenbar; dauerhaft gespeichert ist nur die Ablehnung (K7). Ein Befehl wird geschwärzt,
 * bevor irgendetwas aus ihm wird: Normalisierung, Kennung, Anzeige.
 */
import type { NormalizedEvent, SessionRecord, SkillOrAgent, SkillSuggestion, SkillSuggestionsView } from "@ancientvoid/contracts";
import { commandRun, mineSequences, sequenceSteps, type CommandRun, type SequenceCandidate } from "../domain/command-sequences.ts";
import { recommendForPrompt } from "../domain/recommend.ts";

const KEY_DISMISSED = "skills.dismissedSuggestions";
/** Ausgewertet werden die jüngsten Sessions des Projekts; ältere ändern die Schwelle nicht mehr. */
export const SCAN_SESSIONS = 40;
const MAX_SUGGESTIONS = 5;
/** Wiederholtes Abfragen innerhalb dieser Frist liest die Journale nicht erneut. */
const CACHE_MS = 60_000;

export interface SuggestionsDeps {
  skillsFor(projectPath: string): Promise<SkillOrAgent[]>;
  sessions(): readonly SessionRecord[];
  /** Journal einer Session mit aufgelösten Blobs (K5). */
  events(sessionId: string): Promise<readonly NormalizedEvent[]>;
  /** Ablehnungen bleiben über einen Neustart; null = dieser Hub hat keinen Einstellungsspeicher. */
  settings: { get(key: string): string | null; set(key: string, value: string): void } | null;
  /** Schwärzt Geheimnisse in einem Befehl. */
  redact(text: string): string;
  /** Kennung einer Folge aus Projekt und normalisierter Folge (infrastructure/suggestion-ids.ts). */
  idOf(project: string, gram: string): string;
}

type Dismissed = Record<string, Record<string, string>>;

// Nicht lesbar heißt: nichts abgelehnt, die Vorschläge stehen wieder zur Entscheidung.
function readDismissed(deps: SuggestionsDeps): Dismissed {
  const raw = deps.settings?.get(KEY_DISMISSED);
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    return typeof parsed === "object" && parsed !== null ? (parsed as Dismissed) : {};
  } catch {
    return {};
  }
}

function toSuggestion(deps: SuggestionsDeps, project: string, candidate: SequenceCandidate, skills: readonly SkillOrAgent[]): SkillSuggestion {
  const commands = sequenceSteps(candidate.gram);
  const match = recommendForPrompt(commands.join(" "), skills);
  const existing = match?.mode === "match" && match.kind === "skill" ? match : null;
  return {
    id: deps.idOf(project, candidate.gram),
    commands,
    hits: candidate.hits,
    sessions: candidate.sessions.length,
    lastSeenAt: candidate.lastSeenAt,
    scriptName: candidate.suggestion,
    action: existing ? "extend" : "create",
    skill: existing?.name ?? null,
  };
}

export function createSuggestions(deps: SuggestionsDeps) {
  const cache = new Map<string, { at: number; value: Promise<SkillSuggestionsView> }>();

  async function compute(project: string): Promise<SkillSuggestionsView> {
    const dismissed = readDismissed(deps)[project] ?? {};
    const sessions = deps
      .sessions()
      .filter((session) => session.project === project)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, SCAN_SESSIONS);
    const [runs, skills] = await Promise.all([
      Promise.all(
        sessions.map(async (session): Promise<CommandRun> => {
          const run = commandRun(await deps.events(session.id), session.id);
          return { ...run, cost: { usd: session.costUsd }, commands: run.commands.map((call) => ({ ...call, cmd: deps.redact(call.cmd) })) };
        }),
      ),
      deps.skillsFor(project),
    ]);
    return {
      project,
      scannedSessions: sessions.length,
      suggestions: mineSequences(runs)
        .filter((candidate) => !(deps.idOf(project, candidate.gram) in dismissed))
        .slice(0, MAX_SUGGESTIONS)
        .map((candidate) => toSuggestion(deps, project, candidate, skills)),
    };
  }

  return {
    suggestionsFor(project: string): Promise<SkillSuggestionsView> {
      const hit = cache.get(project);
      if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
      const value = compute(project);
      cache.set(project, { at: Date.now(), value });
      void value.catch(() => cache.delete(project));
      return value;
    },
    dismiss(project: string, id: string): boolean {
      if (!deps.settings) return false;
      const all = readDismissed(deps);
      deps.settings.set(KEY_DISMISSED, JSON.stringify({ ...all, [project]: { ...all[project], [id]: new Date().toISOString() } }));
      cache.delete(project);
      return true;
    },
  };
}
