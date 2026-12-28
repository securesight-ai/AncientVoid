/**
 * Feature-Texte Evaluation — generiert (EPIC-P112 T112.60 / R6, T112.104).
 * Quelle: scripts/i18n-catalog/features.json — nicht von Hand pflegen.
 * tEvaluation(key): Schlüssel geprüft vom Compiler. tEvaluationDynamic(key): zur Laufzeit gebildete
 * Schlüssel, nur im Namensraum des Eigentümers. Gemeinsame Texte (common) bleiben bei shared `t`.
 */
// shared `t` gereicht: eine Importzeile für eigene und gemeinsame Texte.
import { translate, t, type I18nParams } from "../../shared/i18n/index.ts";
export { t };

const de = {
  "evaluation.candidate": "Kandidat",
  "evaluation.check": "Prüfung",
  "evaluation.check.acceptance": "Abnahme",
  "evaluation.check.lint": "Lint",
  "evaluation.check.policy": "Regeltreue",
  "evaluation.check.runtime": "Lauf ohne Fehler",
  "evaluation.check.typecheck": "Typprüfung",
  "evaluation.comparison": "Vergleich und Befunde",
  "evaluation.effort": "Aufwand",
  "evaluation.effort.contextChars": "Repo-Fakten (Zeichen)",
  "evaluation.effort.costUsd": "Ausführung (USD)",
  "evaluation.effort.enhancerMs": "Prompt-Verbesserung (ms)",
  "evaluation.effort.tokens": "Ausführung (Tokens)",
  "evaluation.effort.totalMs": "Gesamtzeit (ms)",
  "evaluation.effort.wallMs": "Ausführung (ms)",
  "evaluation.empty": "Noch keine Evaluationsserie erfasst.",
  "evaluation.enqueue": "Vergleich einreihen",
  "evaluation.error": "Serien konnten nicht geladen werden.",
  "evaluation.evidence": "Laufbelege",
  "evaluation.harness_all": "Alle",
  "evaluation.harness_available": "Nur am Hub registrierte Harnesses",
  "evaluation.harness_axes":
    "Qualität|Kosten|Geschwindigkeit|Aufgabe|Modell|Effort|Harness|Punkte|Standardfehler",
  "evaluation.harness_error":
    "Import fehlgeschlagen. Prüfe CSV-Format, Dateigröße und Gerätespeicher.",
  "evaluation.harness_local": "Ausgewählte lokale Serie verwenden",
  "evaluation.harness_method":
    "Erfolgsquote je Aufgabe, relative Kosten und Dauer pro Versuch. Gewichte zählen anteilig. Das Diagramm zeigt Qualität über Kosten. Der Standardfehler beschreibt die Streuung des Mittelwerts über mehrere Aufgaben. Kleine Stichproben sind unsicher. Lokale Serien zeigen das Modell nur bei eindeutiger Zuordnung. Der Effort wurde dort nicht erhoben.",
  "evaluation.harness_missing": "Modell oder Effort im lokalen Katalog nicht verfügbar.",
  "evaluation.harness_pick": "Höchste gewichtete Punktzahl",
  "evaluation.harness_start": "Übernehmen",
  "evaluation.harness_tab": "Harnesses",
  "evaluation.harness_unclear":
    "Keine eindeutige Empfehlung. Prüfe Aufgabenmenge, fehlende Werte und Gewichtung.",
  "evaluation.harness_upload":
    "trials.csv oder trials.csv.gz importieren (bis 128 MiB entpackt)",
  "evaluation.inconsistent":
    "Die Serie mischt Korpus- oder Protokollstände und ist nicht vergleichbar.",
  "evaluation.interruption.approval": "Freigabe blieb offen",
  "evaluation.interruption.infrastructure": "Prüfstand oder Anbieter ausgefallen",
  "evaluation.interruption.timeout": "Zeitlimit im Agentenzug erreicht",
  "evaluation.interruptions": "Abgebrochene Versuche",
  "evaluation.kind.context": "Kontext",
  "evaluation.kind.guardrail": "Guardrail",
  "evaluation.kind.hook": "Hook",
  "evaluation.kind.rule": "Regel",
  "evaluation.kind.skill": "Skill",
  "evaluation.launch.failed": "Messlauf fehlgeschlagen",
  "evaluation.launch.finished": "Messlauf beendet",
  "evaluation.launch.interrupted": "Messlauf nach einem Neustart unterbrochen",
  "evaluation.launch.partial": "Messlauf unvollständig. Abbrüche stehen im Laufprotokoll.",
  "evaluation.launch.queued": "Wartet auf den laufenden Vergleich",
  "evaluation.launch.running": "Messlauf läuft",
  "evaluation.launchListError":
    "Messprotokolle und laufende Vergleiche konnten nicht geladen werden.",
  "evaluation.legacy": "Serien ohne Repo-Zuordnung",
  "evaluation.loading": "Evaluation wird geladen…",
  "evaluation.minimumEffect":
    "Mindestverbesserung: {percent} Prozentpunkte bei der Qualität oder {percent} Prozent Zeitersparnis",
  "evaluation.next.improved":
    "Mindestens eine Prüfung erreicht die vorab festgelegte Mindestverbesserung.",
  "evaluation.next.regressed":
    "Öffne den Beleg zur seltener bestandenen Prüfung. Prüfe die angezeigte Quelle für diese Aufgabe und wiederhole den Vergleich nach der Korrektur.",
  "evaluation.next.unchanged":
    "Die Qualitäts- und Zeitmessung erreicht den Mindestvorteil nicht. Prüfe anhand der Laufwerte, bei welchen Aufgaben die Änderung wirken sollte.",
  "evaluation.pairedDifference": "Differenz je Paar (Median, Min…Max)",
  "evaluation.pairs": "{n} Laufpaare",
  "evaluation.preset": "Messprotokoll",
  "evaluation.projectsError":
    "Die Repo-Liste konnte nicht vollständig geladen werden. Erfasste Serien sind weiterhin verfügbar.",
  "evaluation.reason.coverage":
    "Vervollständige fehlende Paare oder ersetze doppelte Läufe. Verglichen werden mindestens fünf eindeutige Paare.",
  "evaluation.reason.drift":
    "Wiederhole beide Arme mit demselben Korpus, Harness, Modell und Protokollstand.",
  "evaluation.reason.efficiency":
    "Bei gleichen Prüfergebnissen war der Kandidat in jedem Paar schneller. Der Median der Zeitersparnis erreicht den festgelegten Schwellenwert.",
  "evaluation.reason.unverified":
    "Prüfe, ob die Änderung in jedem Lauf wirksam war und die erforderliche Regelprüfung erfasst wurde.",
  "evaluation.reference": "Referenz",
  "evaluation.repo": "Repository",
  "evaluation.repoEmpty":
    "Für dieses Repo ist kein Vergleich erfasst. Lege einen Aufgabenkorpus mit ausführbaren Abnahmen an und erfasse die Referenz- und Kandidatenläufe.",
  "evaluation.runEvidence": "Sitzung {n}",
  "evaluation.runs": "{n} Läufe",
  "evaluation.series": "Serie",
  "evaluation.start": "Vergleich starten",
  "evaluation.startError": "Der Vergleich konnte nicht gestartet werden.",
  "evaluation.status.improved": "Verbessert",
  "evaluation.status.insufficient": "Evidenz fehlt",
  "evaluation.status.regressed": "Verschlechtert",
  "evaluation.status.unchanged": "Kein messbarer Mehrwert",
  "evaluation.title": "Evaluationsserien",
} as const;

const en: Record<keyof typeof de, string> = {
  "evaluation.candidate": "Candidate",
  "evaluation.check": "Check",
  "evaluation.check.acceptance": "Acceptance",
  "evaluation.check.lint": "Lint",
  "evaluation.check.policy": "Policy compliance",
  "evaluation.check.runtime": "Error-free run",
  "evaluation.check.typecheck": "Type check",
  "evaluation.comparison": "Comparison and findings",
  "evaluation.effort": "Effort",
  "evaluation.effort.contextChars": "Repository facts (characters)",
  "evaluation.effort.costUsd": "Execution (USD)",
  "evaluation.effort.enhancerMs": "Prompt enhancement (ms)",
  "evaluation.effort.tokens": "Execution (tokens)",
  "evaluation.effort.totalMs": "Total time (ms)",
  "evaluation.effort.wallMs": "Execution (ms)",
  "evaluation.empty": "No evaluation series recorded yet.",
  "evaluation.enqueue": "Queue comparison",
  "evaluation.error": "Could not load series.",
  "evaluation.evidence": "Run evidence",
  "evaluation.harness_all": "All",
  "evaluation.harness_available": "Only harnesses registered on the hub",
  "evaluation.harness_axes":
    "Quality|Cost|Speed|Task|Model|Effort|Harness|Score|Standard error",
  "evaluation.harness_error": "Import failed. Check CSV format, size and device storage.",
  "evaluation.harness_local": "Use selected local series",
  "evaluation.harness_method":
    "Per-task success rate, relative cost and time per attempt. Weights are proportional. The plot shows quality versus cost. Standard error refers to the mean across multiple tasks. Small samples are uncertain. Local series show the model only when unambiguous. Effort was not recorded.",
  "evaluation.harness_missing": "Model or effort unavailable in the local catalog.",
  "evaluation.harness_pick": "Highest weighted score",
  "evaluation.harness_start": "Use setup",
  "evaluation.harness_tab": "Harnesses",
  "evaluation.harness_unclear":
    "No unique recommendation. Check task sets, missing values and weights.",
  "evaluation.harness_upload":
    "Import trials.csv or trials.csv.gz (up to 128 MiB uncompressed)",
  "evaluation.inconsistent":
    "The series mixes corpus or protocol versions and is not comparable.",
  "evaluation.interruption.approval": "Approval remained pending",
  "evaluation.interruption.infrastructure":
    "Evaluation infrastructure or provider unavailable",
  "evaluation.interruption.timeout": "Agent turn reached its time limit",
  "evaluation.interruptions": "Interrupted attempts",
  "evaluation.kind.context": "Context",
  "evaluation.kind.guardrail": "Guardrail",
  "evaluation.kind.hook": "Hook",
  "evaluation.kind.rule": "Rule",
  "evaluation.kind.skill": "Skill",
  "evaluation.launch.failed": "Evaluation failed",
  "evaluation.launch.finished": "Evaluation finished",
  "evaluation.launch.interrupted": "Evaluation interrupted by restart",
  "evaluation.launch.partial": "Evaluation incomplete. See the run log for aborted attempts.",
  "evaluation.launch.queued": "Waiting for the current comparison",
  "evaluation.launch.running": "Evaluation running",
  "evaluation.launchListError": "Could not load protocols and current comparisons.",
  "evaluation.legacy": "Series without a repository",
  "evaluation.loading": "Loading evaluation…",
  "evaluation.minimumEffect":
    "Threshold: {percent} percentage points on quality or {percent} percent less time",
  "evaluation.next.improved": "At least one check reaches the predefined minimum improvement.",
  "evaluation.next.regressed":
    "Open the evidence for the check that passed less often. Inspect the listed source for this task, then rerun the comparison after correcting it.",
  "evaluation.next.unchanged":
    "Quality and time measurements fall short of the threshold. Use the run results to verify which tasks the change is expected to affect.",
  "evaluation.pairedDifference": "Paired difference (median, min…max)",
  "evaluation.pairs": "{n} run pairs",
  "evaluation.preset": "Evaluation protocol",
  "evaluation.projectsError":
    "The repository list could not be loaded in full. Recorded series are still available.",
  "evaluation.reason.coverage":
    "Complete missing pairs or replace duplicate runs. At least five unique pairs are required.",
  "evaluation.reason.drift":
    "Repeat both arms with the same corpus, harness, model and protocol version.",
  "evaluation.reason.efficiency":
    "The candidate was faster in every pair with identical check results. The median time saving meets the threshold.",
  "evaluation.reason.unverified":
    "Verify that the change took effect in every run and that the required policy check was recorded.",
  "evaluation.reference": "Reference",
  "evaluation.repo": "Repository",
  "evaluation.repoEmpty":
    "No comparison is recorded for this repository. Prepare tasks with executable checks and record reference and candidate runs.",
  "evaluation.runEvidence": "Session {n}",
  "evaluation.runs": "{n} runs",
  "evaluation.series": "Series",
  "evaluation.start": "Start comparison",
  "evaluation.startError": "Could not start the comparison.",
  "evaluation.status.improved": "Improved",
  "evaluation.status.insufficient": "Insufficient evidence",
  "evaluation.status.regressed": "Regressed",
  "evaluation.status.unchanged": "No measurable improvement",
  "evaluation.title": "Evaluation series",
};

const catalogs = { de, en };

export type EvaluationI18nKey = keyof typeof de;
export type EvaluationI18nPattern = `evaluation.${string}`;

export function tEvaluation(key: EvaluationI18nKey, params?: I18nParams): string {
  return translate(catalogs, key, params);
}

export function tEvaluationDynamic(key: EvaluationI18nPattern, params?: I18nParams): string {
  return translate(catalogs, key, params);
}
