/**
 * EPIC-P106 T106.25 — Composition-Bindung für `skills` (ADR-0146): das Feature braucht die
 * konfigurierten Projekt-Wurzeln, weil das Verfahren „Katalogwurzel finden + Basis-Skills anlegen"
 * (BUG-0021) Konfigurationswissen brauchte und bisher in `route-context.ts` stand.
 * EPIC-P114 T114.8: dazu Sessions, Journal und Speicher für die Skill-Vorschläge.
 */
import type { SessionsApi } from "../features/sessions/application/api.ts";
import { redactSecrets } from "../features/sessions/domain/handover.ts";
import { createSkillsFeature, type SkillsApi } from "../features/skills/index.ts";

/** Was `skills` aus den Journalen braucht: die Sessions des Hub und den Einstellungsspeicher. */
export interface SkillsJournal {
  sessions: Pick<SessionsApi, "list" | "tail" | "readBlob">;
  settings: { get(key: string): string | null; set(key: string, value: string): void } | null;
}

export function wireSkills(projectRoots: readonly string[], journal: SkillsJournal): SkillsApi {
  return createSkillsFeature({
    projectRoots,
    sessions: () => journal.sessions.list(),
    events: async (sessionId) => {
      const events = await journal.sessions.tail(sessionId, 0, Number.MAX_SAFE_INTEGER);
      // K5: ein großes Payload liegt im Blob, die Zeile trägt nur Anker und Vorschau.
      return Promise.all(
        events.map(async (event) => {
          const anchor = event.payload as { truncated?: unknown } | undefined;
          if (!event.blobRef || !anchor?.truncated) return event;
          const blob = await journal.sessions.readBlob(sessionId, event.blobRef.replace(/^sha256:/, ""));
          return { ...event, payload: JSON.parse(blob.toString("utf8")) as Record<string, unknown> };
        }),
      );
    },
    settings: journal.settings,
    redact: redactSecrets,
  });
}
