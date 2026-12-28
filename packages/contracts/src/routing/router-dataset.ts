import type { RoutingRecord } from "./record.ts";
import { TIER_LEVEL, type RoutingTier, type TaskClass, type TaskClassOrigin, type TaskRisk } from "./task.ts";

/**
 * EPIC-P102 T102.4: Export des Journals als Router-Datensatz (AC-P102-4, AC-P102-18).
 *
 * Jedes Merkmal trägt seine Herkunft als Rechtefeld. Was ein Cloud-Koordinator geschrieben
 * hat, ist bis zur Freigabe durch P89 T89.3 nicht dabei; der Export zählt, was er verwirft.
 * Label ist die günstigste Stufe, deren Ergebnis die Prüfung bestand — ein Prüfergebnis und
 * damit eigene Daten.
 */

/** Freigegebene Herkünfte; `coordinator` fehlt mit Absicht. */
export type RouterFeatureSource = "human" | "rule" | "router";

export interface RouterFeature<T> {
  value: T;
  source: RouterFeatureSource;
}

export interface RouterFeatures {
  text?: RouterFeature<string>;
  class?: RouterFeature<TaskClass>;
  risks?: RouterFeature<TaskRisk[]>;
  hasCheck?: RouterFeature<boolean>;
  skills?: RouterFeature<string[]>;
}

export interface RouterExample {
  project: string | null;
  features: RouterFeatures;
  label: RoutingTier;
}

export interface RouterDataset {
  examples: RouterExample[];
  dropped: {
    /** Merkmale ohne Rechtefreigabe. */
    features: number;
    /** Aufgaben, von denen nach den Rechten kein Merkmal bleibt. */
    withoutFeatures: number;
    /** Aufgaben ohne bestandene Prüfung. */
    unlabeled: number;
  };
}

const CLASS_SOURCE: Readonly<Record<TaskClassOrigin, RouterFeatureSource | null>> = {
  note: "human",
  rule: "rule",
  router: "router",
  coordinator: null,
};

/** Versuche derselben Aufgabe gehören zusammen; ohne Aufgabenbezug steht jeder für sich. */
function byTask(records: readonly RoutingRecord[]): RoutingRecord[][] {
  const groups = new Map<string, RoutingRecord[]>();
  for (const record of records) {
    const { kind, id, task } = record.entry.scope;
    const key = JSON.stringify(task === null ? [record.id] : [kind, id, task]);
    const group = groups.get(key);
    if (group) group.push(record);
    else groups.set(key, [record]);
  }
  return [...groups.values()];
}

function cheapestPassed(attempts: readonly RoutingRecord[]): RoutingTier | null {
  let best: RoutingTier | null = null;
  for (const { entry, feedback } of attempts) {
    if (feedback?.check !== "passed" || entry.decision.outcome !== "routed") continue;
    // Grüne Prüfung, aber von S verworfen: kein Beleg, dass die Stufe genügt.
    if (feedback.sample?.verdict === "failed") continue;
    if (best === null || TIER_LEVEL[entry.decision.tier] < TIER_LEVEL[best]) best = entry.decision.tier;
  }
  return best;
}

/** Merkmale der ersten Schätzung: spätere Versuche kennen schon den Ausgang. */
function releasedFeatures(first: RoutingRecord): { features: RouterFeatures; withheld: number } {
  const { task } = first.entry;
  const classSource = CLASS_SOURCE[task.classOrigin];
  // Stammt Klasse oder Text vom Koordinator, ist es sein Plan: Risiken, Prüfbefehl und Skills auch.
  const planSource = first.text?.author === "coordinator" ? null : classSource;
  const features: RouterFeatures = {};
  let withheld = 0;
  if (first.text) {
    if (first.text.author === "human") features.text = { value: first.text.value, source: "human" };
    else withheld++;
  }
  if (classSource) features.class = { value: task.class, source: classSource };
  else withheld++;
  if (planSource) {
    features.risks = { value: task.risks, source: planSource };
    features.hasCheck = { value: task.check !== null, source: planSource };
    features.skills = { value: task.skills, source: planSource };
  } else {
    withheld += 3;
  }
  return { features, withheld };
}

export function buildRouterDataset(records: readonly RoutingRecord[]): RouterDataset {
  const dataset: RouterDataset = { examples: [], dropped: { features: 0, withoutFeatures: 0, unlabeled: 0 } };
  for (const attempts of byTask(records)) {
    const label = cheapestPassed(attempts);
    if (label === null) {
      dataset.dropped.unlabeled++;
      continue;
    }
    const first = attempts[0]!;
    const { features, withheld } = releasedFeatures(first);
    dataset.dropped.features += withheld;
    if (Object.keys(features).length === 0) dataset.dropped.withoutFeatures++;
    else dataset.examples.push({ project: first.project, features, label });
  }
  return dataset;
}
