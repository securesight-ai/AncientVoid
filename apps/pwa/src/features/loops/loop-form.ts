import { LOOP_NEW } from "@ancientvoid/contracts";
import type { LoopInfo, LoopOnboarding, LoopSpec } from "@ancientvoid/contracts";

/** Eingaben des Formulars „Neues Repo anbinden“ — das Geheimnis bleibt im Speicher dieses Formulars. */
export interface OnboardDraft {
  values: Record<string, string>;
  secret: string;
}

export const emptyOnboard: OnboardDraft = { values: {}, secret: "" };

/**
 * BUG-0337: Loop-Patches als Funktion auf den **aktuellen** Stand. Ein später
 * Effekt (Modell-Vorberelegung) darf eine neuere Wahl (Betriebsart) nicht mit
 * einem veralteten Verschluss überschreiben.
 */
export function applyLoopSpec(
  current: LoopSpec | null,
  next: LoopSpec | null | ((prev: LoopSpec | null) => LoopSpec | null),
): LoopSpec | null {
  return typeof next === "function" ? next(current) : next;
}

/** Öffnet die Auswahl das Anbinden-Formular? */
export function isOnboarding(info: LoopInfo | null, spec: LoopSpec | null): boolean {
  const ob = info?.capabilities?.onboarding;
  return !!ob && spec?.options?.[ob.optionKey] === LOOP_NEW;
}

/** Startvorgabe für einen frisch gewählten Loop: Voreinstellungen kommen vom Loop, „riskant“ ist nie die Vorgabe. */
export function defaultLoopSpec(info: LoopInfo): LoopSpec {
  const caps = info.capabilities;
  if (!caps) return { id: info.id };
  const mode = caps.modes.find((m) => !caps.riskyModes.includes(m)) ?? caps.modes[0];
  const orchestrator = caps.orchestrators[0];
  const options: Record<string, string> = {};
  for (const o of caps.options) {
    if (o.kind === "select" && o.choices?.[0]) options[o.key] = o.choices[0].value;
    if (o.kind === "toggle") options[o.key] = "false";
  }
  return { id: info.id, ...(mode ? { mode } : {}), ...(orchestrator ? { orchestrator } : {}), options };
}

/** Pflicht-Selects des Anbindungsformulars zeigen ihre erste Wahl ohnehin an —
 * dieser Wert muss auch im Zustand stehen, sonst blockiert der Start mit
 * „… fehlt“, obwohl das Dropdown gefüllt aussieht (aSPARK „Art“, securesight
 * „Betriebsmodus“/„Provider“; Nutzerfund 2026-10-30: „Starten tut nichts“).
 * Eine leere erste Wahl (securesight „Modell“: „Standard-Routing“) wird nicht
 * gepatcht: Sie trägt nichts bei, und als Patch erzeugte sie bei jedem Render
 * ein neues Objekt — endloser Render-Loop, die PWA fror ein (BUG-0083). */
export function onboardSelectDefaults(onboarding: LoopOnboarding, values: Record<string, string>): Record<string, string> {
  const patch: Record<string, string> = {};
  for (const f of onboarding.fields) {
    const first = f.kind === "select" ? f.choices?.[0]?.value : undefined;
    if (first?.trim() && !values[f.key]?.trim()) patch[f.key] = first;
  }
  if (Object.keys(patch).length === 0) return values;
  return { ...values, ...patch };
}

/** `prefill: "project"`-Felder (ADR-0045) bekommen den im Dialog gewählten
 * Projektpfad — solange sie leer sind oder genau den letzten von uns
 * gesetzten Wert halten (eine eigene Eingabe gewinnt immer). `filled` merkt,
 * was wir zuletzt eingetragen haben; der Aufrufer hält es neben dem Zustand. */
export function onboardProjectDefaults(
  onboarding: LoopOnboarding,
  values: Record<string, string>,
  project: string,
  filled: Record<string, string> = {},
): { values: Record<string, string>; filled: Record<string, string> } {
  const fields = onboarding.fields.filter((f) => f.prefill === "project");
  if (fields.length === 0 || !project) return { values, filled };
  const nowFilled = { ...filled };
  let next: Record<string, string> | null = null;
  for (const f of fields) {
    const cur = values[f.key] ?? "";
    if (cur && filled[f.key] !== cur) {
      nowFilled[f.key] = ""; // eigene Eingabe — nicht mehr unsere
      continue;
    }
    if (cur === project) {
      nowFilled[f.key] = project;
      continue;
    }
    next ??= { ...values };
    next[f.key] = project;
    nowFilled[f.key] = project;
  }
  return next ? { values: next, filled: nowFilled } : { values, filled: nowFilled };
}

/** Was vor dem Start noch fehlt — null heißt: startbar. Die Antwort ist ein Satz für die Oberfläche. */
export function loopBlocker(info: LoopInfo | null, spec: LoopSpec | null, confirmed: boolean, onboard: OnboardDraft = emptyOnboard): string | null {
  if (!info || !spec) return null;
  const caps = info.capabilities;
  if (!info.available || !caps) return info.reason ?? "Loop nicht verbunden";
  const ob = caps.onboarding;
  if (ob && isOnboarding(info, spec)) {
    for (const f of ob.fields) if (f.required && !onboard.values[f.key]?.trim()) return `${f.label} fehlt`;
    if (ob.secret && !onboard.secret.trim()) return `${ob.secret.label} fehlt`;
  }
  for (const o of caps.options) {
    if (ob && o.key === ob.optionKey && isOnboarding(info, spec)) continue;
    // ADR-0140: `requiredUnless` — geschuldet nur, solange die genannte Option leer bleibt (Befehl ohne Agent).
    const owed = o.required || (o.requiredUnless !== undefined && !spec.options?.[o.requiredUnless]?.trim());
    if (owed && !spec.options?.[o.key]?.trim()) return `${o.label} fehlt`;
  }
  if (spec.mode && caps.riskyModes.includes(spec.mode) && !confirmed) return `Betriebsart „${spec.mode}“ braucht deine Bestätigung`;
  return null;
}
