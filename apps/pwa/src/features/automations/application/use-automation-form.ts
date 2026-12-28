import { useEffect, useRef, useState } from "preact/hooks";
import type { ActionDefinition, AutomationInfo, AutomationPreview, AutomationSchedule, AutomationTarget } from "@ancientvoid/contracts";
import { useClient } from "./frame-context.ts";
import { sha256Hex } from "./sha256.ts";

export interface AutomationDraft {
  label: string;
  targetKind: "session" | "swarm" | "script";
  templateId: string;
  actionId: string;
  harness: string;
  model: string;
  project: string;
  workdir: "worktree" | "direct";
  scheduleKind: "preset" | "cron";
  preset: "hourly" | "daily" | "weekly" | "weekday";
  localTime: string;
  weekdays: number[];
  cron: string;
  timezone: string;
  precheckActionId: string;
  maxParallel: number;
  missedGraceMinutes: number;
  promptText: string;
}

type ScheduleDraft = Pick<AutomationDraft, "scheduleKind" | "preset" | "localTime" | "weekdays" | "cron" | "timezone">;

/** Ein Weg vom Formular zum Zeitplan: Vorschau und Speichern können nicht auseinanderlaufen. */
export function scheduleOf(d: ScheduleDraft): AutomationSchedule {
  return d.scheduleKind === "cron"
    ? { kind: "cron", cron: d.cron.trim(), timezone: d.timezone.trim() }
    : { kind: "preset", preset: d.preset, ...(d.preset === "hourly" ? {} : { localTime: d.localTime }), ...(d.preset === "weekly" ? { weekdays: d.weekdays } : {}), timezone: d.timezone.trim() };
}

/** So lange muss die Eingabe ruhen, bevor der Hub rechnet. */
const PREVIEW_DELAY_MS = 300;

/** Die nächsten zwei Termine vor dem Speichern (AC-P128-6); eine spätere Antwort ersetzt nie eine neuere Eingabe. */
export function useSchedulePreview(schedule: AutomationSchedule, disabled: boolean) {
  const client = useClient();
  const [answer, setAnswer] = useState<{ for: string; occurrences: AutomationPreview["occurrences"] | null; error: string } | null>(null);
  const wanted = JSON.stringify(schedule);
  useEffect(() => {
    if (disabled) return;
    let current = true;
    const timer = setTimeout(() => {
      client.automationPreview(JSON.parse(wanted) as AutomationSchedule)
        .then(({ occurrences }) => { if (current) setAnswer({ for: wanted, occurrences, error: "" }); })
        .catch((err: unknown) => { if (current) setAnswer({ for: wanted, occurrences: null, error: err instanceof Error ? err.message : String(err) }); });
    }, PREVIEW_DELAY_MS);
    return () => { current = false; clearTimeout(timer); };
  }, [client, wanted, disabled]);
  // Nur die Antwort auf genau diese Eingabe zählt: Alte Termine mit neuer Zeitzone wären falsch.
  const fresh = !disabled && answer?.for === wanted ? answer : null;
  return { occurrences: fresh?.occurrences ?? null, error: fresh?.error ?? "" };
}

/** Registrierte Aktionen eines Projekts (ADR-0080) — lazily, sobald ein Skript-Ziel und ein Projekt stehen; spätere Antworten ersetzen frühere nie. */
export function useProjectActions(enabled: boolean, project: string) {
  const client = useClient();
  const [actions, setActions] = useState<ActionDefinition[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const seq = useRef(0);
  useEffect(() => {
    if (!enabled) return;
    const path = project.trim();
    if (!path) { setActions(null); setError(""); return; }
    const current = ++seq.current;
    let alive = true;
    setLoading(true); setError("");
    client.automationActions(path)
      .then((res) => { if (alive && current === seq.current) setActions(res.actions); })
      .catch((err: unknown) => { if (alive && current === seq.current) { setActions(null); setError(err instanceof Error ? err.message : "Aktionen nicht lesbar"); } })
      .finally(() => { if (alive && current === seq.current) setLoading(false); });
    return () => { alive = false; };
  }, [enabled, project]);
  return { actions, loading, error };
}

/** Speichern einer Automation: Eigentümer-Host ablesen, Pflichtfelder prüfen, Definition bauen, anlegen oder ändern. */
export function useAutomationSave(editing: AutomationInfo | null, disabled: boolean, onSaved: () => void) {
  const client = useClient();
  const existing = editing?.definition ?? null;
  const target = existing?.target;
  const [hostId, setHostId] = useState(existing?.hostId ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (hostId) return;
    let alive = true;
    // Der Scheduler feuert nur auf dem Eigentümer-Host — deshalb den echten hostId ablesen, nicht raten.
    void client.fleetHello().then((h) => alive && setHostId(h.hostId)).catch(() => {});
    return () => {
      alive = false;
    };
  }, [hostId]);

  const save = async (d: AutomationDraft) => {
    setError("");
    if (disabled || !navigator.onLine) { setError("Offline — Speichern ist gesperrt."); return; }
    // EPIC-P91: Speichern würde aus dem Dark-Ziel still ein Session-Ziel machen.
    if (target?.kind === "loop") { setError("Dark-Automationen werden mit hubctl bearbeitet."); return; }
    if (!d.label.trim() || (d.targetKind === "session" && (!d.harness || !d.project.trim() || ((!existing || target?.kind !== "session") && !d.promptText.trim())))
      || (d.targetKind === "swarm" && !d.templateId) || (d.targetKind === "script" && (!d.project.trim() || !d.actionId))) {
      setError("Label und vollständiges Ziel sind Pflicht. Neue Sessions brauchen einen Prompt; Skripte brauchen Projekt und Aktion.");
      return;
    }
    if (!hostId) {
      setError("Host-ID des Hubs konnte nicht abgelesen werden — erneut versuchen.");
      return;
    }
    setBusy(true);
    try {
      const promptBlobSha256 = d.promptText.trim() ? await sha256Hex(d.promptText) : target?.kind === "session" ? target.promptBlobSha256 : "";
      const schedule = scheduleOf(d);
      const definition = {
        id: existing?.id ?? crypto.randomUUID(),
        label: d.label.trim(),
        generation: existing?.generation ?? 1,
        enabled: false, // Neuanfang/Zurücksetzung: die Aktivierung ist die separate Freigabe.
        hostId,
        schedule,
        target: (d.targetKind === "swarm" ? { kind: "swarm", templateId: d.templateId }
          : d.targetKind === "script" ? { kind: "script", project: d.project.trim(), actionId: d.actionId }
          : { kind: "session", harness: d.harness, ...(d.model.trim() ? { model: d.model.trim() } : {}), workdir: d.workdir, project: d.project.trim(), promptBlobSha256 }) satisfies AutomationTarget,
        ...(d.precheckActionId.trim() ? { precheckActionId: d.precheckActionId.trim() } : {}),
        precheckDeadlineMs: 60_000,
        grant: { maxParallel: d.maxParallel, missedGraceMs: d.missedGraceMinutes * 60_000 },
        createdAtUtc: existing?.createdAtUtc ?? new Date().toISOString(),
      };
      if (existing) {
        await client.automationUpdate(existing.id, definition, d.targetKind === "session" && d.promptText.trim() ? d.promptText : undefined);
      } else {
        await client.automationCreate(definition, d.targetKind === "session" ? d.promptText : undefined);
      }
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Speichern fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  };
  return { error, busy, save };
}
