import type { StatusI18nKey as StatusKey } from "../i18n.ts";

/**
 * EPIC-P128 T128.7: Je Anbieter vier getrennte Angaben — Verbindung, Anmeldung, Modelle, Kontingent.
 * Jede trägt Quelle, Zeitpunkt und Gültigkeit. Was niemand gemessen hat, heißt „unbekannt“, nie Null (AC-P128-5).
 */
export type FactField = "reach" | "auth" | "models" | "quota" | "power";
/** `unsupported`: gibt es hier grundsätzlich nicht; `unknown`: gibt es, wurde aber nicht gemessen. */
export type FactState = "ok" | "warn" | "bad" | "stale" | "unknown" | "unsupported" | "loading";

export interface ProviderFact {
  field: FactField;
  state: FactState;
  text: StatusKey;
  params?: Record<string, string | number>;
  source: StatusKey;
  unit?: StatusKey;
  /** Messfenster, z. B. `five_hour`. */
  period?: string;
  /** Zeitpunkt der Messung; null = nie gemessen. */
  at: string | null;
  /** Bis dahin gilt der Wert; null = keine Angabe. */
  until?: string | null;
}

/** Eine Quelle antwortet, lädt noch oder ist ausgefallen — der letzte Fall ist nie „leer“. */
export type Sourced<T> = { state: "idle" } | { state: "loading" } | { state: "failed" } | { state: "ok"; value: T; at: string };

export interface CatalogAnswer {
  models: { id: string }[] | null;
  catalogError?: string;
  catalogErrorCategory?: string;
}
export interface InventoryAnswer { version: string | null }
export interface UsageAnswer {
  supported: boolean;
  quota: { windows: { id: string; utilization: number; resetsAt: string }[]; overageAvailable?: boolean } | null;
  observedAt: string | null;
}

/** Eine Kontingent- oder Endpoint-Messung gilt nach einer Stunde als alt, der Sekundentakt der Engines nach zwei Minuten. */
const STALE_MS = 3_600_000;
const ENGINE_STALE_MS = 120_000;

const isOld = (at: string, now: number, limit: number) => now - Date.parse(at) > limit;

function programFact(inventory: Sourced<InventoryAnswer | null>): ProviderFact {
  const base = { field: "reach", source: "status.source_probe", at: inventory.state === "ok" ? inventory.at : null } as const;
  if (inventory.state === "idle") return { ...base, state: "unknown", text: "status.verdict_unchecked" };
  if (inventory.state === "loading") return { ...base, state: "loading", text: "status.fact_loading" };
  if (inventory.state === "failed") return { ...base, state: "unknown", text: "status.reach_probe_failed" };
  // Adapter ohne eigenes Programm (sie lesen nur vorhandene Sitzungen). Die Version des Adapter-Moduls ist keine Programmversion.
  if (!inventory.value) return { ...base, state: "unknown", text: "status.reach_no_probe", at: null };
  return inventory.value.version
    ? { ...base, state: "ok", text: "status.reach_program", params: { version: inventory.value.version } }
    : { ...base, state: "bad", text: "status.reach_program_missing" };
}

function modelsFact(catalog: Sourced<CatalogAnswer>): ProviderFact {
  const base = { field: "models", source: "status.source_catalog", unit: "status.unit_models", at: catalog.state === "ok" ? catalog.at : null } as const;
  if (catalog.state === "idle") return { ...base, state: "unknown", text: "status.verdict_unchecked" };
  if (catalog.state === "loading") return { ...base, state: "loading", text: "status.fact_loading" };
  if (catalog.state === "failed") return { ...base, state: "unknown", text: "status.source_failed" };
  if (catalog.value.catalogError) return { ...base, state: "warn", text: "status.models_error", params: { reason: catalog.value.catalogError } };
  if (catalog.value.models === null) return { ...base, state: "unsupported", text: "status.models_no_catalog" };
  return { ...base, state: catalog.value.models.length > 0 ? "ok" : "warn", text: "status.models_count", params: { n: catalog.value.models.length } };
}

/** Ein Eintrag je Messfenster. Vorn steht das engste laufende, es bestimmt das Urteil der Karte. */
function quotaFacts(usage: UsageAnswer | undefined, now: number): ProviderFact[] {
  const base = { field: "quota", source: "status.source_quota", unit: "status.unit_quota", at: usage?.observedAt ?? null } as const;
  if (!usage) return [{ ...base, state: "unknown", text: "status.source_failed" }];
  if (!usage.supported) return [{ ...base, state: "unsupported", text: "status.quota_unsupported" }];
  const { quota, observedAt } = usage;
  if (!quota || quota.windows.length === 0 || !observedAt) return [{ ...base, state: "unknown", text: "status.quota_unmeasured" }];
  const runs = (w: { resetsAt: string }) => Date.parse(w.resetsAt) > now;
  return [...quota.windows]
    .sort((a, b) => Number(runs(b)) - Number(runs(a)) || b.utilization - a.utilization)
    .map((w): ProviderFact => {
      const measured = { ...base, period: w.id, until: w.resetsAt, params: { percent: Math.round(w.utilization * 100) } };
      // Nach dem Ende des Fensters sagt der alte Wert nichts mehr über heute.
      if (!runs(w)) return { ...measured, state: "stale", text: "status.quota_expired" };
      if (w.utilization >= 1) return { ...measured, state: "bad", text: quota.overageAvailable ? "status.quota_used_overage" : "status.quota_used_up" };
      if (isOld(observedAt, now, STALE_MS)) return { ...measured, state: "stale", text: "status.quota_used" };
      return { ...measured, state: w.utilization >= 0.8 ? "warn" : "ok", text: "status.quota_used" };
    });
}

/** Die Programme melden ihren Anmeldestand nicht selbst. Belegt ist er nur durch einen Fehler oder eine Kontingentmeldung. */
function programAuthFact(catalog: Sourced<CatalogAnswer>, usage: UsageAnswer | undefined, now: number): ProviderFact {
  if (catalog.state === "ok" && catalog.value.catalogErrorCategory === "auth") {
    return { field: "auth", state: "bad", text: "status.auth_failed", source: "status.source_catalog", at: catalog.at };
  }
  if (usage?.quota && usage.observedAt) {
    const old = isOld(usage.observedAt, now, STALE_MS);
    return { field: "auth", state: old ? "stale" : "ok", text: "status.auth_seen", source: "status.source_quota", at: usage.observedAt };
  }
  return { field: "auth", state: "unknown", text: "status.auth_not_reported", source: "status.source_none", at: null };
}

export function programFacts(input: { inventory: Sourced<InventoryAnswer | null>; catalog: Sourced<CatalogAnswer>; usage: UsageAnswer | undefined; now: number }): ProviderFact[] {
  return [
    programFact(input.inventory),
    programAuthFact(input.catalog, input.usage, input.now),
    modelsFact(input.catalog),
    ...quotaFacts(input.usage, input.now),
  ];
}

export interface EndpointAnswer {
  hasKey: boolean;
  models: string[];
  probe: { at: string; ok: boolean; httpStatus: number | null; detail: string | null } | null;
}

/** Endpoint aus den Einstellungen. Die Probe läuft ohne Schlüssel: 401 beweist Erreichbarkeit, nicht die Anmeldung. */
export function endpointFacts(endpoint: EndpointAnswer, now: number): ProviderFact[] {
  const { probe } = endpoint;
  const old = probe !== null && isOld(probe.at, now, STALE_MS);
  const source = "status.source_endpoint_probe" as const;
  const reach: ProviderFact = !probe
    ? { field: "reach", state: "unknown", text: "status.reach_unprobed", source, at: null }
    : probe.ok
      ? { field: "reach", state: old ? "stale" : "ok", text: "status.reach_http", params: { code: probe.httpStatus ?? "?" }, source, at: probe.at }
      : { field: "reach", state: old ? "stale" : "bad", text: "status.reach_down", params: { reason: probe.detail ?? "?" }, source, at: probe.at };
  const wantsLogin = probe?.httpStatus === 401 || probe?.httpStatus === 403;
  const auth: ProviderFact = endpoint.hasKey
    ? { field: "auth", state: "unknown", text: "status.auth_key_untested", source: "status.source_settings", at: null }
    : wantsLogin
      ? { field: "auth", state: "bad", text: "status.auth_key_missing", source, at: probe.at }
      : { field: "auth", state: "unknown", text: "status.auth_no_key", source: "status.source_settings", at: null };
  return [
    reach,
    auth,
    endpoint.models.length > 0
      ? { field: "models", state: "ok", text: "status.models_configured", params: { n: endpoint.models.length }, source: "status.source_settings", unit: "status.unit_models", at: null }
      : { field: "models", state: "unknown", text: "status.models_none_configured", source: "status.source_settings", unit: "status.unit_models", at: null },
    { field: "quota", state: "unsupported", text: "status.quota_unsupported", source: "status.source_none", at: null },
  ];
}

/** EPIC-P95 T95.2/T95.4: Anbieterkonto, das der Hub selbst abfragt — Fenster oder Guthaben, nie beides erfunden. */
export function accountFacts(
  account: { observedAt: string | null; error: string | null; windows: { id: string; utilization: number; resetsAt: string }[]; balances: { currency: string; total: string }[]; available: boolean | null },
  now: number,
): ProviderFact[] {
  const source = "status.source_account" as const;
  const at = account.observedAt;
  const old = at !== null && isOld(at, now, STALE_MS);
  const reach: ProviderFact = account.error
    ? { field: "reach", state: at === null ? "bad" : "warn", text: "status.reach_account_error", params: { reason: account.error }, source, at }
    : { field: "reach", state: old ? "stale" : "ok", text: "status.reach_account", source, at };
  if (account.balances.length > 0) {
    const state = account.available === false ? "bad" : old ? "stale" : "ok";
    return [reach, ...account.balances.map((b): ProviderFact => ({ field: "quota", period: b.currency, state, text: "status.balance", params: { amount: b.total, currency: b.currency }, source, at }))];
  }
  if (account.windows.length === 0) return [reach, { field: "quota", state: "unknown", text: "status.quota_unmeasured", source, at }];
  const quota = quotaFacts({ supported: true, quota: { windows: account.windows }, observedAt: at }, now);
  return [reach, ...quota.map((fact): ProviderFact => ({ ...fact, source }))];
}

/** Lokale Engine aus dem Inferenz-Tracker. Den Zustand je Modell liefert erst EPIC-P118. */
export function engineFacts(engine: { ok: boolean; lastSampleAt: string | null }, now: number, power: ProviderFact[] = []): ProviderFact[] {
  const source = "status.source_engine" as const;
  const at = engine.lastSampleAt;
  const old = at !== null && isOld(at, now, ENGINE_STALE_MS);
  const reach: ProviderFact = engine.ok
    ? { field: "reach", state: at === null ? "unknown" : old ? "stale" : "ok", text: at === null ? "status.reach_unprobed" : "status.reach_engine", source, at }
    : { field: "reach", state: "bad", text: "status.reach_engine_down", source, at };
  return [
    reach,
    { field: "auth", state: "unsupported", text: "status.auth_local", source: "status.source_none", at: null },
    { field: "models", state: "unknown", text: "status.models_see_inference", source: "status.source_none", at: null },
    // EPIC-P95 T95.5: lokal gibt es kein Kontingent, dafür den Strom des Rechners.
    ...(power.length > 0 ? power : [{ field: "quota", state: "unsupported", text: "status.quota_local", source: "status.source_none", at: null } as const]),
  ];
}

/** Ohne Hub ist nichts mehr aktuell, auch wenn die letzte Messung jung ist. */
export function withoutHub(facts: ProviderFact[]): ProviderFact[] {
  return facts.map((fact) => (fact.at && (fact.state === "ok" || fact.state === "warn") ? { ...fact, state: "stale" } : fact));
}

export type Verdict = "ready" | "reachable" | "auth" | "down" | "empty" | "stale" | "unchecked" | "loading";

/** Ein Wort je Karte: das dringendste zuerst, „bereit“ nur mit frischem Beleg. */
export function verdictOf(kind: ProviderKind, facts: ProviderFact[]): Verdict {
  const state = (field: FactField) => facts.find((f) => f.field === field)?.state;
  if (state("reach") === "bad") return "down";
  if (state("auth") === "bad") return "auth";
  if (state("quota") === "bad") return "empty";
  if (state("reach") === "loading") return "loading";
  // Ein altes Kontingent macht den Anbieter nicht alt — wer ihn heute nicht nutzt, hat keine neuere Messung.
  if (state("reach") === "stale") return "stale";
  if (state("reach") === "ok") return kind === "program" ? "ready" : "reachable";
  return "unchecked";
}

export type ProviderKind = "program" | "endpoint" | "engine" | "account";
export interface ProviderEntry<A = unknown> {
  /** Eindeutig je Rechner, Art und Konto: zwei Konten desselben Programms bleiben zwei Einträge. */
  key: string;
  kind: ProviderKind;
  id: string;
  name: string;
  /** Programm, wenn es anders heißt als der Eintrag (zweites Konto). */
  harness?: string;
  facts: ProviderFact[];
  verdict: Verdict;
  adapter?: A;
}

const URGENCY: readonly Verdict[] = ["down", "auth", "empty", "stale", "unchecked", "loading", "reachable", "ready"];

/** Was Handeln braucht, steht oben; sonst bleibt die Reihenfolge der Konfiguration. */
export function byUrgency<E extends ProviderEntry>(entries: readonly E[]): E[] {
  return entries.map((entry, i) => ({ entry, i })).sort((a, b) => URGENCY.indexOf(a.entry.verdict) - URGENCY.indexOf(b.entry.verdict) || a.i - b.i).map(({ entry }) => entry);
}

export function providerCounts(entries: readonly ProviderEntry[]): { total: number; ready: number; check: number; open: number } {
  const count = (...wanted: Verdict[]) => entries.filter((e) => wanted.includes(e.verdict)).length;
  return { total: entries.length, ready: count("ready", "reachable"), check: count("down", "auth", "empty", "stale"), open: count("unchecked", "loading") };
}
