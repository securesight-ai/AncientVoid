import type { StandLabel, StandSource } from "@ancientvoid/contracts";
import { tOverview, type OverviewI18nKey } from "../i18n.ts";

/** EPIC-P123 T123.5 / ADR-0165: die Worte zum Etikett und zu seiner Quelle — der Hub liefert den Wert, hier steht nur der Text. */
const LABEL_KEY: Record<StandLabel, OverviewI18nKey> = {
  approval: "overview.stand_label_approval",
  "workdir-missing": "overview.stand_label_workdir_missing",
  error: "overview.stand_label_error",
  working: "overview.stand_label_working",
  done: "overview.stand_label_done",
  "ci-red": "overview.stand_label_ci_red",
  "no-pr": "overview.stand_label_no_pr",
  "pr-open": "overview.stand_label_pr_open",
  uncommitted: "overview.stand_label_uncommitted",
  merged: "overview.stand_label_merged",
  unknown: "overview.stand_label_unknown",
  ready: "overview.stand_label_ready",
};

/** `null`: die Quelle hat kein Alter — der Hub selbst oder das Register trifft live zu. */
const SOURCE_KEY: Record<StandSource, OverviewI18nKey | null> = {
  execution: null,
  background: null,
  human: "overview.stand_source_human",
  git: "overview.stand_source_git",
  forge: "overview.stand_source_forge",
  none: null,
};

export function standLabel(label: StandLabel): string {
  return tOverview(LABEL_KEY[label]);
}

/** Quelle und Alter, zum Beispiel „Git, vor 2 min“; leer, wenn es nichts zu datieren gibt. */
export function standAge(source: StandSource, measuredAt: string | null, ago: (iso: string) => string): string {
  const key = SOURCE_KEY[source];
  if (key === null || measuredAt === null) return "";
  return tOverview("overview.stand_age", { source: tOverview(key), ago: ago(measuredAt) });
}
