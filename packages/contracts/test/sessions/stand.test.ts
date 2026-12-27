import { describe, expect, it } from "vitest";
import { PULL_REQUEST_NOT_MEASURED } from "../../src/sessions/pull-request-state.ts";
import type { PullRequestState } from "../../src/sessions/pull-request-state.ts";
import type { SideStatus, SideStatusStory } from "../../src/sessions/side-status.ts";
import { deriveSessionStand, SessionStand, type SessionStand as Stand } from "../../src/sessions/stand.ts";
import { WORK_STATE_NOT_MEASURED } from "../../src/sessions/work-state.ts";
import type { WorkState } from "../../src/sessions/work-state.ts";

/** EPIC-P123 T123.5 / ADR-0165: das Etikett, je Zeile der Tabelle im Epic §3 ein Fall, erster Treffer gewinnt. */

type Input = Parameters<typeof deriveSessionStand>[0];
type Over = Partial<Input>;

const T = "2026-12-24T12:00:00.000Z";
const measured: WorkState = { ...WORK_STATE_NOT_MEASURED, outcome: "measured", reason: null, changedFiles: 0, ahead: 0, behind: 0, base: "main", measuredAt: T };
const workdirGone: WorkState = { ...measured, outcome: "workdir-missing", changedFiles: null, ahead: null, behind: null, base: null };
const prNone: PullRequestState = { ...PULL_REQUEST_NOT_MEASURED, outcome: "none", measuredAt: T };
const prOpen: PullRequestState = { ...prNone, outcome: "open", number: 7, title: "Auftrag", ci: "green" };
const prMerged: PullRequestState = { ...PULL_REQUEST_NOT_MEASURED, outcome: "merged", number: 12, title: "Alles fertig", measuredAt: T };
/** Ein ruhiges Register: keine laufende und keine beendete Arbeit. */
const calm: SideStatus = { kinds: [], stories: [], ended: [] };
const run: SideStatusStory = { kind: "background", id: "job:1", label: "gate", origin: "harness", since: T, next: null, running: false, unknownKind: null };
const cron: SideStatusStory = { ...run, kind: "cron", id: "automation:1", label: "Nachts", since: null, next: T };

function stand(over: Over = {}): Stand {
  return deriveSessionStand({ status: "idle", workState: measured, pullRequest: prNone, sideStatus: calm, doneAt: null, ...over });
}

const TABLE: readonly [string, Over, Stand["group"], Stand["label"], Stand["source"], string | null][] = [
  ["Rang 1: Freigabe nötig", { status: "waiting_approval" }, "blocked", "approval", "execution", null],
  ["Rang 1 gewinnt vor allem: Freigabe trotz erledigt und Hintergrundlauf", { status: "waiting_approval", doneAt: T, sideStatus: { ...calm, kinds: ["background"], stories: [run] } }, "blocked", "approval", "execution", null],
  ["Rang 2: Arbeitsordner fehlt", { workState: workdirGone }, "blocked", "workdir-missing", "git", T],
  ["Rang 2 gilt nicht für eine beendete Session", { status: "stopped", workState: workdirGone }, "idle", "unknown", "git", T],
  ["Rang 3: Fehler", { status: "error" }, "blocked", "error", "execution", null],
  ["Rang 3: unterbrochen ist ein Fehler", { status: "interrupted" }, "blocked", "error", "execution", null],
  ["Rang 4: Zug läuft", { status: "working" }, "running", "working", "execution", null],
  ["Rang 4: Zug beginnt", { status: "starting" }, "running", "working", "execution", null],
  ["Rang 4: Zug endet", { status: "stopping" }, "running", "working", "execution", null],
  ["Rang 4: Register nicht leer", { sideStatus: { ...calm, kinds: ["background"], stories: [run] } }, "running", "working", "background", null],
  ["Rang 4: ein geplanter Cron-Termin ist keine laufende Arbeit", { sideStatus: { ...calm, kinds: ["cron"], stories: [cron] } }, "idle", "ready", "none", null],
  ["Rang 4: ein laufender Cron-Termin ist laufende Arbeit", { sideStatus: { ...calm, kinds: ["cron"], stories: [{ ...cron, running: true }] } }, "running", "working", "background", null],
  ["Rang 5: erledigt verdrängt PR offen", { doneAt: T, pullRequest: prOpen }, "done", "done", "human", T],
  ["Rang 5: erledigt verdrängt nicht committet", { doneAt: T, workState: { ...measured, changedFiles: 4 } }, "done", "done", "human", T],
  ["Rang 5: Hintergrundlauf gewinnt vor erledigt", { doneAt: T, sideStatus: { ...calm, kinds: ["background"], stories: [run] } }, "running", "working", "background", null],
  ["Rang 6: CI rot", { pullRequest: { ...prOpen, ci: "red" } }, "blocked", "ci-red", "forge", T],
  ["Rang 6 verlangt einen offenen PR: rot am gemergten PR ist kein Treffer", { pullRequest: { ...prMerged, ci: "red" } }, "done", "merged", "forge", T],
  ["Rang 7: eigene Commits, kein PR", { workState: { ...measured, ahead: 2 } }, "unfinished", "no-pr", "git", T],
  ["Rang 7: geschlossener PR ohne Merge zählt als kein PR", { workState: { ...measured, ahead: 2 }, pullRequest: { ...prNone, outcome: "closed", number: 9, title: "Versuch" } }, "unfinished", "no-pr", "git", T],
  ["Rang 7 gewinnt vor nicht committet", { workState: { ...measured, ahead: 2, changedFiles: 3 } }, "unfinished", "no-pr", "git", T],
  ["Rang 8: PR offen, CI läuft", { pullRequest: { ...prOpen, ci: "pending" } }, "unfinished", "pr-open", "forge", T],
  ["Rang 8: PR offen, CI grün", { pullRequest: prOpen }, "unfinished", "pr-open", "forge", T],
  ["Rang 8: PR offen ohne lesbare CI", { pullRequest: { ...prOpen, ci: null } }, "unfinished", "pr-open", "forge", T],
  ["Rang 9: nicht committet", { workState: { ...measured, changedFiles: 3 } }, "unfinished", "uncommitted", "git", T],
  ["Rang 10: gemergt", { pullRequest: prMerged }, "done", "merged", "forge", T],
  ["Rang 11: bereit", {}, "idle", "ready", "none", null],
  ["Rang 11: geparkt ohne Arbeit ist bereit", { status: "parked" }, "idle", "ready", "none", null],
  ["Rang 11: ohne eigene Commits wird der Forge nicht gemessen, ohne eigene Arbeit bleibt es bereit", { pullRequest: PULL_REQUEST_NOT_MEASURED }, "idle", "ready", "none", null],
  ["noch nicht gemessener Forge mit eigenen Commits: unbekannt, nicht „ohne PR“", { workState: { ...measured, ahead: 1 }, pullRequest: PULL_REQUEST_NOT_MEASURED }, "idle", "unknown", "forge", null],
  ["unbekannt: kein Git", { workState: { ...WORK_STATE_NOT_MEASURED, reason: "no-git" }, pullRequest: PULL_REQUEST_NOT_MEASURED }, "idle", "unknown", "git", null],
  ["unbekannt: noch nicht gemessen", { workState: WORK_STATE_NOT_MEASURED, pullRequest: PULL_REQUEST_NOT_MEASURED }, "idle", "unknown", "git", null],
  ["unbekannt: nie gemergt, wenn Git nichts hergibt (AC-P123-2)", { workState: WORK_STATE_NOT_MEASURED, pullRequest: prMerged }, "idle", "unknown", "git", null],
  ["unbekannt: Git gemessen, Forge nicht lesbar", { pullRequest: { ...PULL_REQUEST_NOT_MEASURED, error: "no-credentials" } }, "idle", "unknown", "forge", null],
  ["unbekannt: ein nicht ablesbarer Forge ist kein „ohne PR“", { workState: { ...measured, ahead: 2 }, pullRequest: PULL_REQUEST_NOT_MEASURED }, "idle", "unknown", "forge", null],
  ["ein abgelaufener Wert bleibt beim letzten guten Stand", { workState: { ...measured, changedFiles: 2, staleError: "timeout" } }, "unfinished", "uncommitted", "git", T],
];

describe("deriveSessionStand (EPIC-P123 T123.5, ADR-0165)", () => {
  it.each(TABLE)("%s", (_name, over, group, label, source, measuredAt) => {
    expect(stand(over)).toEqual({ group, label, source, measuredAt });
  });

  it("das Etikett trägt Gruppe, Quelle und Alter und erfüllt seinen eigenen Vertrag", () => {
    const s = stand({ workState: { ...measured, changedFiles: 1 } });
    expect(SessionStand.parse(s)).toEqual(s);
    expect(SessionStand.safeParse({ ...s, unbekanntesFeld: 1 }).success).toBe(false);
    expect(SessionStand.safeParse({ ...s, label: "fertig" }).success).toBe(false);
    expect(SessionStand.safeParse({ ...s, group: "offen" }).success).toBe(false);
    expect(SessionStand.safeParse({ ...s, source: "pwa" }).success).toBe(false);
  });

  it("ändert nichts an seinen Eingaben", () => {
    const input: Input = { status: "working", workState: measured, pullRequest: prMerged, sideStatus: { ...calm, kinds: ["background"], stories: [run] }, doneAt: T };
    const before = JSON.stringify(input);
    deriveSessionStand(input);
    expect(JSON.stringify(input)).toBe(before);
  });
});
