/**
 * P112 T112.99 — Statistik: Adressen vom Router, Evaluation als Reiter von außen.
 */
import { appHttp } from "../shared/session/http.ts";
import type { ComponentChildren } from "preact";
import { createStatisticsFeature } from "../features/statistics/index.ts";
import { pageHash, statTabHash } from "./route.ts";

let evaluation: (() => ComponentChildren) | null = null;
export function setStatisticsEvaluationTab(render: () => ComponentChildren): void {
  evaluation = render;
}

export const statisticsFeature = createStatisticsFeature({
  http: appHttp,
  hashes: {
    statistik: pageHash("statistics"),
    hosts: statTabHash("hosts"),
    metriken: statTabHash("metriken"),
    inferenz: statTabHash("inferenz"),
    evaluation: statTabHash("evaluation"),
  },
  evaluationTab: () => evaluation?.() ?? null,
});
