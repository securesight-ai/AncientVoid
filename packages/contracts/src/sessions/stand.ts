import { z } from "zod";
import type { PullRequestState } from "./pull-request-state.ts";
import type { SessionStatus } from "./session.ts";
import type { SideStatus } from "./side-status.ts";
import type { WorkState } from "./work-state.ts";

/**
 * EPIC-P123 T123.5 / ADR-0165: Stand einer Session — ein Etikett aus drei Fakten (Ausführung, Arbeit
 * aus Git und Forge, Hintergrundläufe), abgeleitet in einer reinen Funktion. Leitet der Hub ab und
 * liefert es mit der Liste (Feld `stand`); die PWA zeigt es und rät nichts. Nicht gespeichert (K7):
 * bei jedem Abruf neu aus den gemessenen Fakten. Der erste Treffer gewinnt.
 */
export const STAND_GROUPS = ["blocked", "running", "unfinished", "done", "idle"] as const;
export const StandGroup = z.enum(STAND_GROUPS);
export type StandGroup = z.infer<typeof StandGroup>;

/** Reihenfolge = Rang der Tabelle: Freigabe nötig, Arbeitsordner fehlt, Fehler, arbeitet, erledigt, CI rot, ohne PR, PR offen, nicht committet, gemergt; danach unbekannt, bereit. */
export const STAND_LABELS = [
  "approval",
  "workdir-missing",
  "error",
  "working",
  "done",
  "ci-red",
  "no-pr",
  "pr-open",
  "uncommitted",
  "merged",
  "unknown",
  "ready",
] as const;
export const StandLabel = z.enum(STAND_LABELS);
export type StandLabel = z.infer<typeof StandLabel>;

/** Welcher Fakt das Etikett gesetzt hat. `execution`: der Hub selbst; `background`: das Register; `human`: von Hand gesetzt; `none`: nichts traf zu. */
export const STAND_SOURCES = ["execution", "git", "background", "human", "forge", "none"] as const;
export const StandSource = z.enum(STAND_SOURCES);
export type StandSource = z.infer<typeof StandSource>;

export const SessionStand = z
  .object({
    group: StandGroup,
    label: StandLabel,
    source: StandSource,
    /** Zeitpunkt der Messung des Faktors (ISO). `null`: der Fakt wird nicht gemessen oder war noch nie zu messen. */
    measuredAt: z.string().nullable(),
  })
  .strict();
export type SessionStand = z.infer<typeof SessionStand>;

/** Züge, in denen ein Auftrag beginnt, läuft oder gerade endet. */
const TURN_RUNNING: readonly SessionStatus[] = ["starting", "working", "stopping"];

/** Was nach den Rängen 1 bis 9 noch offen ist: Arbeit, Git und Forge. */
function restStand(workState: WorkState, pullRequest: PullRequestState): SessionStand {
  const gitKnown = workState.outcome === "measured";
  // „Gemergt“ setzt die Forge — aber liefert Git nichts, bleibt es bei „unbekannt“, nie „gemergt“ (AC-P123-2).
  if (pullRequest.outcome === "merged" && gitKnown) return { group: "done", label: "merged", source: "forge", measuredAt: pullRequest.measuredAt };
  if (!gitKnown) return { group: "idle", label: "unknown", source: "git", measuredAt: workState.measuredAt };
  // Ohne eigene Commits kann die Session keinen PR haben; der Forge wird dann nicht gemessen (ADR-0163) — ohne eigene Arbeit bleibt es bereit.
  // Mit eigenen Commits oder einer Fehlerklasse ist die Lage am Forge nicht bekannt.
  if (pullRequest.outcome === "unknown" && ((workState.ahead ?? 0) > 0 || pullRequest.error !== null)) {
    return { group: "idle", label: "unknown", source: "forge", measuredAt: pullRequest.measuredAt };
  }
  return { group: "idle", label: "ready", source: "none", measuredAt: null };
}

export function deriveSessionStand(input: {
  status: SessionStatus;
  workState: WorkState;
  pullRequest: PullRequestState;
  sideStatus: SideStatus;
  /** Von einem Menschen gesetzt (ADR-0162); `null` heißt: nicht gesetzt. */
  doneAt: string | null;
}): SessionStand {
  const { status, workState, pullRequest, sideStatus, doneAt } = input;
  const fromGit = (label: Extract<StandLabel, "workdir-missing" | "no-pr" | "uncommitted">, group: "blocked" | "unfinished"): SessionStand => ({
    group,
    label,
    source: "git",
    measuredAt: workState.measuredAt,
  });
  if (status === "waiting_approval") return { group: "blocked", label: "approval", source: "execution", measuredAt: null };
  if (workState.outcome === "workdir-missing" && status !== "stopped") return fromGit("workdir-missing", "blocked");
  if (status === "error" || status === "interrupted") return { group: "blocked", label: "error", source: "execution", measuredAt: null };
  // Ein geplanter Cron-Termin ist keine laufende Arbeit; ein laufender schon. Ein Hintergrundlauf
  // stellt eine ruhige Session auf „working“ — das Register ist der genauere Fakt, darum zuerst.
  if (sideStatus.stories.some((story) => story.kind !== "cron" || story.running)) {
    return { group: "running", label: "working", source: "background", measuredAt: null };
  }
  if (TURN_RUNNING.includes(status)) return { group: "running", label: "working", source: "execution", measuredAt: null };
  if (doneAt !== null) return { group: "done", label: "done", source: "human", measuredAt: doneAt };
  if (pullRequest.outcome === "open" && pullRequest.ci === "red") return { group: "blocked", label: "ci-red", source: "forge", measuredAt: pullRequest.measuredAt };
  if ((workState.ahead ?? 0) > 0 && (pullRequest.outcome === "none" || pullRequest.outcome === "closed")) return fromGit("no-pr", "unfinished");
  if (pullRequest.outcome === "open") return { group: "unfinished", label: "pr-open", source: "forge", measuredAt: pullRequest.measuredAt };
  if ((workState.changedFiles ?? 0) > 0) return fromGit("uncommitted", "unfinished");
  return restStand(workState, pullRequest);
}
