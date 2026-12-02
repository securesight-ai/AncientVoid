import { win32 } from "node:path";
import { LOOP_ADAPTER_PREFIX, type NormalizedEvent, type NotificationAction, type NotificationLevel, type NotificationMessageKey } from "@ancientvoid/contracts";

export interface NotificationDraft {
  level: NotificationLevel;
  /** Deutscher Fallback-Titel — bleibt auch mit messageKey gefüllt (Alt-Clients, Alt-Journal). */
  title: string;
  detail: string | null;
  kind: string;
  /** EPIC-P61 T61.7 / ADR-0101: Katalogschlüssel für determinierte Texte. */
  messageKey?: NotificationMessageKey;
  params?: Record<string, string | number>;
}

export interface NotificationContext {
  adapter: string;
  project: string;
}

/** Anzeigename eines Projektpfads. Ein Windows-Hub meldet `C:\…`; win32.basename trennt an / und \ (BUG-0196). */
export function projectName(project: string): string {
  return win32.basename(project) || project;
}

/** EPIC-P67 T67.6: gespeicherten Aktionsknopf lesen — kaputter JSON-Stand gilt als "keine Aktion", nie als Absturz. */
export function parseNotificationAction(raw: string | null | undefined): NotificationAction | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { label?: unknown; method?: unknown; path?: unknown };
    if (typeof parsed.label === "string" && parsed.label !== "" && parsed.method === "POST" && typeof parsed.path === "string" && parsed.path.startsWith("/api/")) {
      return { label: parsed.label, method: "POST", path: parsed.path };
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * ADR-0015: which events deserve the user's attention outside the open
 * session. Everything else stays in the session's own history.
 */
export function notificationFor(event: NormalizedEvent, ctx: NotificationContext): NotificationDraft | null {
  const payload = event.payload as Record<string, unknown>;
  const kind = typeof payload.kind === "string" ? payload.kind : "";
  const where = projectName(ctx.project);
  const text = (value: unknown): string | null => (typeof value === "string" && value.length > 0 ? value : null);
  // BUG-0340: Loop-Meldungen nennen das Ziel des Laufs (Epic, Aufgabe, Bug), nicht den Projektordner,
  // und hängen den PR an, wenn es einen gibt.
  const loop = text(payload.epic) ?? where;
  const prUrl = text(payload.prUrl);
  const withPr = (detail: string | null): string | null => (prUrl ? `${detail ? `${detail} · ` : ""}PR: ${prUrl}` : detail);
  switch (kind) {
    // EPIC-P97: one warning each — as an error it would count as the run's one failure.
    case "access.needed":
    case "access.secret_seen": {
      const name = text(payload.name) ?? "?";
      const missing = kind === "access.needed";
      return {
        level: "warning",
        title: `${where} · ${missing ? "Zugang fehlt" : "Neues Geheimnis gesehen"}`,
        // A key file has several lines: it never belongs into the NAME=value file.
        detail:
          name === "PRIVATE_KEY"
            ? "Ein privater Schlüssel gehört in eine eigene Datei, nicht in den Chat."
            : payload.rule === true
              ? `Nimm den Befehl als sudo-Regel in ${text(payload.path) ?? "rules.json"} auf.`
              : `Trage ${name} in ${text(payload.path) ?? "die Zugangsdatei"} ein.`,
        kind,
        messageKey: missing ? "notification.access_needed" : "notification.access_secret_seen",
        params: { project: where, name },
      };
    }
    case "provider.error":
      return { level: "error", title: `${where} · ${event.summary}`, detail: text(payload.detail), kind };
    case "session.start_failed":
      return { level: "error", title: `${where} · ${ctx.adapter}: Start fehlgeschlagen`, detail: text(payload.error), kind, messageKey: "notification.start_failed", params: { project: where, adapter: ctx.adapter } };
    case "session.recovery_failed":
      return { level: "error", title: `${where} · Wiederherstellung fehlgeschlagen`, detail: text(payload.reason), kind, messageKey: "notification.recovery_failed", params: { project: where } };
    case "adapter.down":
      return { level: "error", title: `${where} · ${ctx.adapter} antwortet nicht`, detail: text(payload.detail), kind, messageKey: "notification.adapter_down", params: { project: where, adapter: ctx.adapter } };
    case "session.interrupted":
      return { level: "warning", title: `${where} · Session unterbrochen`, detail: text(payload.reason), kind, messageKey: "notification.session_interrupted", params: { project: where } };
    case "session.turn_end":
      if (payload.reason === "interrupted") return null;
      // Nutzerfund 2026-11-15: ein abgebrochener Lauf ist eine Fehler-Meldung
      // wert — aber nur eine pro Lauf, mit den Worten des Provider-Fehlers,
      // wenn es einen gab (siehe recordNotifications).
      if (payload.reason === "error") {
        return { level: "error", title: `${where} · Zug fehlgeschlagen`, detail: text(payload.detail) ?? "Der Zug endete mit einem Fehler — Details im Verlauf.", kind: "session.turn_failed", messageKey: "notification.turn_failed", params: { project: where } };
      }
      // BUG-0339: eine Loop führt die Session selbst — ihr Zugende wartet auf niemanden, und jedes
      // Neu-Anstoßen (Reparatur, „Weiter“, Neustart) meldete. Was die Person wissen muss, melden loop.*.
      if (ctx.adapter.startsWith(LOOP_ADAPTER_PREFIX)) return null;
      return { level: "success", title: `${where} · Zug fertig`, detail: `${ctx.adapter} wartet auf den nächsten Prompt.`, kind, messageKey: "notification.turn_done", params: { project: where } };
    case "tool.permission_requested":
      return {
        level: "warning",
        title: `${where} · ${payload.question === true ? "Rückfrage" : "Freigabe nötig"}`,
        detail: event.summary,
        kind,
        messageKey: payload.question === true ? "notification.question" : "notification.approval_needed",
        params: { project: where },
      };
    case "session.steer_pending_approval":
      return { level: "warning", title: `${where} · Freigabe nötig`, detail: "Eine Antwort wartet in den Freigaben.", kind, messageKey: "notification.approval_needed", params: { project: where } };
    // EPIC-P19: ein Loop meldet selbst, wann er eine Person braucht oder gestört ist (AC-P19-2, K9).
    case "loop.hold":
      return { level: "warning", title: `${loop} · Loop wartet auf dich`, detail: withPr(text(payload.reason)), kind, messageKey: "notification.loop_hold", params: { project: loop } };
    case "loop.broken":
      return { level: "error", title: `${loop} · Loop gestört`, detail: withPr(text(payload.reason)), kind, messageKey: "notification.loop_broken", params: { project: loop } };
    // BUG-0340: das Ergebnis nach Status/Stufe, nicht pauschal „eskaliert“ — andere Connectors
    // (securesight-factory: Eskalationsstufe, „factory“) behalten das alte Wort.
    case "loop.notify": {
      const status = text(payload.status);
      const level = text(payload.level);
      const detail = withPr(text(payload.reason));
      // Dark: alles außer gemergt/shadowed hat schon loop.hold gesetzt (mit Gate und Grund) — nicht doppelt.
      if (payload.mode === "dark" && status !== "merged" && status !== "shadowed") return null;
      // Nicht-Dark am Menschen-Gate: der Lauf hat gearbeitet und wartet auf Abnahme — dieselbe Meldung wie der Dark-Halt.
      if (status === "wartend") return { level: "warning", title: `${loop} · Loop wartet auf dich`, detail, kind, messageKey: "notification.loop_hold", params: { project: loop } };
      if (status === "merged" || status === "shadowed" || level === "1") {
        return { level: "success", title: `${loop} · Loop fertig`, detail, kind, messageKey: "notification.loop_done", params: { project: loop } };
      }
      if (level === "2") return { level: "warning", title: `${loop} · Loop gestoppt`, detail, kind, messageKey: "notification.loop_stopped", params: { project: loop } };
      return { level: "warning", title: `${loop} · Loop eskaliert (Stufe ${level ?? "?"})`, detail, kind, messageKey: "notification.loop_escalated", params: { project: loop, level: level ?? "?" } };
    }
    // Nutzerwunsch 02.12.2026: eine Meldung je erledigter Aufgabe — nicht je Zug.
    case "loop.task_done": {
      const task = text(payload.task) ?? "?";
      const count = typeof payload.done === "number" && typeof payload.total === "number" ? `${payload.done} von ${payload.total} Aufgaben` : null;
      return { level: "success", title: `${loop} · ${task} erledigt`, detail: [text(payload.text), count].filter(Boolean).join(" — ") || null, kind, messageKey: "notification.loop_task_done", params: { project: loop, task } };
    }
    case "session.budget_exceeded":
    case "session.daily_cap_exceeded":
      return { level: "warning", title: `${where} · Budget erreicht, pausiert`, detail: null, kind, messageKey: "notification.budget_paused", params: { project: where } };
    case "session.applied":
      return { level: "success", title: `${where} · ins Projekt übernommen`, detail: `${String(payload.files)} Datei(en) nach ${String(payload.into)} (${String(payload.commit)})`, kind, messageKey: "notification.applied", params: { project: where } };
    case "session.writer_takeover":
      return { level: "info", title: `${where} · Gerät übernommen`, detail: `Schreibt jetzt: ${String(payload.to)}`, kind, messageKey: "notification.writer_takeover", params: { project: where } };
    case "operation.uncertain":
      return {
        level: "warning",
        title: `${where} · Ausführung ungewiss`,
        detail: "Der Hub startete neu, während eine freigegebene Aktion lief. Ob sie ankam, ist unklar — bitte im Verlauf prüfen, sie wird nicht wiederholt.",
        kind,
        messageKey: "notification.operation_uncertain",
        params: { project: where },
      };
    case "operation.rejected_changed":
      return { level: "error", title: `${where} · Aktion nicht ausgeführt`, detail: "Die Argumente weichen von der Freigabe ab.", kind, messageKey: "notification.operation_rejected", params: { project: where } };
    // ADR-0076: gescheiterte Hintergrundarbeit blockiert die Wiederaufnahme —
    // das bleibt hängen und gehört auf den Bildschirm, nicht nur in den Verlauf.
    case "session.recovery_blocked":
      return { level: "error", title: `${where} · Hintergrundarbeit fehlgeschlagen`, detail: text(payload.detail), kind, messageKey: "notification.recovery_blocked", params: { project: where } };
    case "session.recovered":
      // 2026-10-25: only warn when the session was ACTIVELY working — an idle
      // session between turns loses nothing by falling back to observed mode.
      // Repeated false "nur noch lesbar" warnings after every hub restart
      // trained users to ignore the bell (observed 2026-10-24).
      return payload.controllable === false && payload.wasWorking === true
        ? { level: "warning", title: `${where} · nach Neustart nicht steuerbar`, detail: "Die Session lief mitten im Zug und ist jetzt nur noch lesbar.", kind, messageKey: "notification.recovered_uncontrollable", params: { project: where } }
        : null;
  }
  // BUG-0162: Nur System-Events sind Prozesswahrheit — thinking/assistant
  // Inhalte, die den String wörtlich enthalten (Agent debuggt Prozesse),
  // sind keine Absturzmeldung.
  if (event.type !== "system") return null;
  const exited = /process exited with code (\d+)/.exec(event.summary);
  if (exited) {
    return { level: "error", title: `${where} · ${ctx.adapter} abgebrochen (Code ${exited[1]})`, detail: "Der Provider-Prozess endete mit einem Fehler. Details im Verlauf.", kind: "process.exit", messageKey: "notification.process_exit", params: { project: where, adapter: ctx.adapter, code: exited[1]! } };
  }
  return null;
}

/** EPIC-P61 T61.7 / ADR-0101: Params-JSON lesen — kaputter Stand gilt als "keine Params", nie als Absturz. */
export function parseNotificationParams(raw: string | null | undefined): Record<string, string | number> | undefined {
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return undefined;
    const out: Record<string, string | number> = {};
    for (const [k, v] of Object.entries(parsed)) if (typeof v === "string" || typeof v === "number") out[k] = v;
    return Object.keys(out).length > 0 ? out : undefined;
  } catch {
    return undefined;
  }
}

/** BUG-0226: Horizont des Notification-Feeds in Tagen. Ältere Zeilen liefert
 * `notifications()` nicht aus und werden (gedrosselt) aus der Tabelle gekappt
 * — die Glocke zeigt einen aktuellen Bestand, kein Archiv. */
export const NOTIFICATION_HORIZON_DAYS = 14;

/** BUG-0226: ISO-Grenze des Horizonts (älter als das wird weder geliefert noch behalten). */
export function notificationHorizonCutoff(now = new Date()): string {
  return new Date(now.getTime() - NOTIFICATION_HORIZON_DAYS * 24 * 3600 * 1000).toISOString();
}
