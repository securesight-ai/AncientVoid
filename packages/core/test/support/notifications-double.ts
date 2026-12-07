/**
 * Test-Doppel der notifications-Fläche (EPIC-P106 T106.56).
 *
 * Die Fläche lebt im Hub (`apps/hub/src/features/notifications`); Kern-Tests dürfen sie nicht
 * importieren (Regel: kein Hub-Feature in Kern-Tests). Was `sessions` hier braucht, ist die
 * Signatur des Zusammenarbeits-Hafens — deshalb dieses Doppel. Es bildet **nur** Kind und Stufe
 * ab und markiert jeden Titel mit `DOPPEL:`: Ein Test, der echte Meldungsformulierungen prüft,
 * fällt hier sichtbar durch und gehört in `apps/hub/test/features/notifications/`.
 */
import type { NormalizedEvent, NotificationAction, NotificationDraft } from "@ancientvoid/contracts";

const LEVELS: Record<string, NotificationDraft["level"]> = {
  "access.needed": "warning",
  "access.secret_seen": "warning",
  "adapter.down": "error",
  "provider.error": "error",
  "session.interrupted": "warning",
  "session.recovery_failed": "error",
  "session.start_failed": "error",
};

export function notificationFor(event: NormalizedEvent, ctx: { adapter: string; project: string }): NotificationDraft | null {
  const payload = event.payload as Record<string, unknown>;
  const kind = typeof payload.kind === "string" ? payload.kind : "";
  if (kind === "session.turn_end") {
    if (payload.reason === "error") return { level: "error", title: `DOPPEL: ${ctx.project} · Zug fehlgeschlagen`, detail: null, kind: "session.turn_failed" };
    if (payload.reason === "interrupted") return null;
    if (ctx.adapter.startsWith("loop:")) return null;
    return { level: "success", title: `DOPPEL: ${ctx.project} · Zug fertig`, detail: null, kind };
  }
  const level = LEVELS[kind];
  if (!level) return null;
  return { level, title: `DOPPEL: ${ctx.project} · ${kind}`, detail: null, kind };
}

export function projectName(project: string): string {
  const parts = project.split(/[\\/]+/).filter((p) => p !== "");
  return parts[parts.length - 1] ?? project;
}

export function notificationHorizonCutoff(now?: Date): string {
  const base = now ?? new Date();
  return new Date(base.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
}

export function parseNotificationAction(raw: string | null | undefined): NotificationAction | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { label?: unknown; method?: unknown; path?: unknown };
    if (typeof parsed.label === "string" && parsed.label !== "" && parsed.method === "POST" && typeof parsed.path === "string") {
      return { label: parsed.label, method: "POST", path: parsed.path };
    }
    return null;
  } catch {
    return null;
  }
}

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
