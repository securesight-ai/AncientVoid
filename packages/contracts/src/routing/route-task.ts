import type { ExcludedRoutingCandidate, RoutingCandidate, RoutingReason, RoutingReasonCode } from "./decision.ts";
import { RoutingDecision } from "./decision.ts";
import type { ProviderAvailability, RoutingAllowlist } from "./environment.ts";
import { RoutingEnvironment } from "./environment.ts";
import {
  FLOOR_RISKS,
  MAX_ESCALATIONS,
  ROUTING_TIERS,
  RoutingTask,
  TIER_LEVEL,
  tierAtLevel,
  type RoutingTier,
  type TaskClass,
  type TaskClassOrigin,
  type TaskRisk,
} from "./task.ts";

/**
 * EPIC-P102 T102.2 (ADR-0159): die Entscheidungsfunktion `routeTask(task, environment)`.
 * Sie ist rein — keine Uhr, kein Zufall, kein I/O — und entscheidet nach den Regeln 1–5 aus
 * EPIC-P102 §3.3, in dieser Reihenfolge. Modellnamen stehen nur in der Policy.
 */

const BODEN: Readonly<Record<TaskClass, RoutingTier>> = { easy: "L", medium: "G", hard: "S", design: "S" };
const KLASSE: Readonly<Record<TaskClass, string>> = { easy: "einfach", medium: "mittel", hard: "schwer", design: "gestaltung" };
const RISIKO: Readonly<Record<TaskRisk, string>> = { safety: "sicherheit", "write-path": "schreibpfad", contract: "contract", design: "gestaltung" };
const HERKUNFT: Readonly<Record<TaskClassOrigin, string>> = {
  note: "Klasse aus dem Vermerk im Epic",
  coordinator: "Klasse vom Koordinator",
  rule: "Klasse nach Regel geschätzt",
  router: "Klasse vom Router geschätzt",
};

const grund = (code: RoutingReasonCode, text: string): RoutingReason => ({ code, text });
const prozent = (anteil: number): string => `${Math.round(anteil * 100)} %`;

/** Ein zulässiger Kandidat mit dem, was die Reihenfolge in seiner Stufe entscheidet. */
interface Kandidat {
  candidate: RoutingCandidate;
  reserve: number | null;
  running: number;
  /** Stelle in der Policy — der letzte Tie-Breaker, damit die Reihenfolge bestimmt bleibt. */
  stelle: number;
}

/**
 * Regel 2 für einen Kandidaten: Boden, dann Allowlist, dann Verfügbarkeit — in der Reihenfolge
 * der Regeln, sodass der erste zutreffende Grund der entscheidende ist. Was unter dem Boden
 * liegt, scheidet ohnehin aus, egal ob es im Rahmen stünde.
 */
function pruefe(candidate: RoutingCandidate, allowlist: RoutingAllowlist, boden: RoutingTier, verfuegbarkeit: ProviderAvailability | undefined): RoutingReason | ProviderAvailability {
  if (TIER_LEVEL[candidate.tier] < TIER_LEVEL[boden]) return grund("below_floor", `Stufe ${candidate.tier} liegt unter dem Boden ${boden}`);
  if (!allowlist.adapters.includes(candidate.adapter)) return grund("not_allowlisted", `Adapter ${candidate.adapter} steht nicht im Rahmen des Laufs`);
  if (!allowlist.models.includes(candidate.model)) return grund("not_allowlisted", `Modell ${candidate.model} steht nicht im Rahmen des Laufs`);
  if (!verfuegbarkeit) return grund("availability_unknown", `Verfügbarkeit von ${candidate.adapter} unbekannt — gilt nicht als frei`);
  if (verfuegbarkeit.state === "excluded") return verfuegbarkeit.reason;
  if (verfuegbarkeit.state === "scarce" && TIER_LEVEL[candidate.tier] < TIER_LEVEL[verfuegbarkeit.minTier]) return verfuegbarkeit.reason;
  return verfuegbarkeit;
}

/** Warum der Gewinner vor dem nächsten Kandidaten derselben Stufe steht. */
function reihenfolgeGrund(sieger: Kandidat, naechster: Kandidat): RoutingReason {
  // Unbekannte Reserve steht hinter jeder bekannten; kennt nur der Gewinner seine, war das der Unterschied.
  if (sieger.reserve !== null && naechster.reserve === null) return grund("largest_reserve", `Größte Restreserve: ${prozent(sieger.reserve)} (beim nächsten unbekannt)`);
  if (sieger.reserve !== null && naechster.reserve !== null && sieger.reserve > naechster.reserve) {
    return grund("largest_reserve", `Größte Restreserve: ${prozent(sieger.reserve)} gegenüber ${prozent(naechster.reserve)}`);
  }
  if (sieger.running < naechster.running) return grund("fewer_running", `Weniger laufende Dispatches: ${sieger.running} gegenüber ${naechster.running}`);
  return grund("policy_order", "Gleicher Stand an Reserve und Dispatches: Reihenfolge der Policy");
}

function einmalig(gruende: readonly RoutingReason[]): RoutingReason[] {
  const gesehen = new Set<string>();
  return gruende.filter((eingrund) => {
    const schluessel = `${eingrund.code}\u0000${eingrund.text}`;
    if (gesehen.has(schluessel)) return false;
    gesehen.add(schluessel);
    return true;
  });
}

/**
 * Warum eine Entscheidung blockiert ist: die Ursachen aller Ausschlüsse. Modelle unter dem Boden
 * fehlen in jeder Aufgabe und sind kein Grund — außer nichts steht auf dem Boden, dann sind
 * genau sie der Grund.
 */
function bloeckeGruende(ausgeschlossen: readonly ExcludedRoutingCandidate[]): RoutingReason[] {
  const ursachen = einmalig(ausgeschlossen.filter((entry) => entry.reason.code !== "below_floor").map((entry) => entry.reason));
  return ursachen.length > 0 ? ursachen : einmalig(ausgeschlossen.map((entry) => entry.reason));
}

/**
 * Entscheidet Adapter und Modell für eine Aufgabe. Liefert `blocked`, wenn Allowlist,
 * Stufe und Verfügbarkeit keinen Kandidaten lassen.
 *
 * Ungültige Aufgabe oder Umgebung werfen den Zod-Fehler am Eingang — ein Fehler des Aufrufers,
 * der nie still zu einer Entscheidung wird. Die Rückgabe entspricht immer `RoutingDecision`.
 */
export function routeTask(task: RoutingTask, environment: RoutingEnvironment): RoutingDecision {
  const aufgabe = RoutingTask.parse(task);
  const { policy, allowlist, availability } = RoutingEnvironment.parse(environment);

  // Regel 1 — Boden aus Klasse und Risiko. Der Risiko-Boden ist übernommen aus
  // securesight-factory `harness/routing.py`, Regel `risk_floor`.
  let boden = BODEN[aufgabe.class];
  const gruende: RoutingReason[] = [
    grund("class_floor", `Klasse ${KLASSE[aufgabe.class]} ⇒ Boden ${boden}`),
    grund("class_origin", HERKUNFT[aufgabe.classOrigin]),
  ];
  const hebende = aufgabe.risks.filter((risiko) => FLOOR_RISKS.includes(risiko));
  if (hebende.length > 0 && boden !== "S") {
    boden = "S";
    gruende.push(grund("risk_floor", `Risiko ${hebende.map((risiko) => RISIKO[risiko]).join(" und ")}: mindestens Stufe S`));
  }
  // Ohne maschinelle Prüfung arbeitet kein schwaches Modell: nie L.
  if (aufgabe.check === null && TIER_LEVEL[boden] < TIER_LEVEL.G) {
    boden = "G";
    gruende.push(grund("no_check", "Kein Prüfbefehl: mindestens Stufe G"));
  }

  // Regel 4 — Eskalation: eine Stufe je Eskalation, höchstens S. Übernommen aus
  // securesight-factory `harness/routing.py`, Regel `escalation`.
  if (aufgabe.escalations > 0) {
    boden = tierAtLevel(TIER_LEVEL[boden] + aufgabe.escalations);
    gruende.push(grund("escalation", `Eskalation ${aufgabe.escalations} von ${MAX_ESCALATIONS}: Boden ${boden}${boden === "S" ? " (höchste Stufe)" : ""}`));
  }

  // Regel 2 — Kandidaten: Allowlist ∩ Stufe ≥ Boden ∩ verfügbar. Alles andere führt `excluded` mit seinem Grund.
  const kandidaten: Kandidat[] = [];
  const ausgeschlossen: ExcludedRoutingCandidate[] = [];
  let stelle = 0;
  for (const [adapter, anbieter] of Object.entries(policy.providers)) {
    const verfuegbarkeit = availability[adapter];
    for (const tier of ROUTING_TIERS) {
      for (const model of anbieter.tiers[tier]) {
        stelle += 1;
        const candidate: RoutingCandidate = { adapter, model, tier };
        const urteil = pruefe(candidate, allowlist, boden, verfuegbarkeit);
        if ("state" in urteil) kandidaten.push({ candidate, reserve: urteil.reserve, running: urteil.running, stelle });
        else ausgeschlossen.push({ candidate, reason: urteil });
      }
    }
  }

  // Regel 5 — leere Kandidatenmenge ⇒ blocked. Es gibt keinen stillen Rückfall auf einen anderen
  // Anbieter (Factory REQ-2201): Außerhalb von Allowlist, Stufe und Verfügbarkeit wird nichts gesucht.
  if (kandidaten.length === 0) {
    return RoutingDecision.parse({ outcome: "blocked", floor: boden, reasons: bloeckeGruende(ausgeschlossen), candidates: [], excluded: ausgeschlossen });
  }

  // Regel 3 — die niedrigste zulässige Stufe gewinnt; in einer Stufe die größte Restreserve, bei
  // Gleichstand weniger laufende Dispatches, zuletzt die Policy. Übernommen aus
  // securesight-factory `harness/routing.py`, Regel `failover`.
  kandidaten.sort(
    (a, b) =>
      TIER_LEVEL[a.candidate.tier] - TIER_LEVEL[b.candidate.tier] ||
      (b.reserve ?? -1) - (a.reserve ?? -1) ||
      a.running - b.running ||
      a.stelle - b.stelle,
  );
  const sieger = kandidaten[0]!;
  const stufe = sieger.candidate.tier;
  gruende.push(stufe === "L" ? grund("local_first", "Lokal zuerst: L ist zulässig und frei") : grund("lowest_tier", `Niedrigste Stufe mit freiem Kandidat: ${stufe}`));
  const naechster = kandidaten[1];
  if (naechster && naechster.candidate.tier === stufe) gruende.push(reihenfolgeGrund(sieger, naechster));

  return RoutingDecision.parse({
    outcome: "routed",
    adapter: sieger.candidate.adapter,
    model: sieger.candidate.model,
    tier: stufe,
    floor: boden,
    reasons: gruende,
    candidates: kandidaten.map((kandidat) => kandidat.candidate),
    excluded: ausgeschlossen,
  });
}
