/**
 * EPIC-P95 T95.2/T95.4: Kontingent und Guthaben je Anbieterkonto. Gefragt wird nur, wenn jemand die Seite liest, und
 * höchstens alle fünf Minuten (AC-P95-9). Gelesen wird nur, was in den Captures vom 29.12.2026 belegt ist; alles
 * andere bleibt weg, statt geraten zu werden (AC-P95-4). Z.ai liefert keinen Fensterbeginn: Ein Neustart zählt nur,
 * wenn er innerhalb einer Fensterlänge in der Zukunft liegt, sonst fällt das Fenster weg und der Grund steht daneben.
 */
import type { AccountQuotaEntry } from "@ancientvoid/contracts";

export interface AccountSource {
  id: string;
  kind: AccountQuotaEntry["kind"];
  label: string;
  url: string;
  apiKeyFile?: string | undefined;
}

export type AccountFetch = (source: AccountSource, path: string) => Promise<unknown>;
export interface AccountQuotaReader {
  list(): Promise<AccountQuotaEntry[]>;
}

const PATH: Record<AccountSource["kind"], string> = { zai: "/api/monitor/usage/quota/limit", deepseek: "/user/balance" };
const FRESH_MS = 300_000;
const RETRY_MS = 60_000;
const HOUR = 3_600_000;
/** Belegte Fensterarten: `type`, `unit`, `number` der Z.ai-Antwort → Fenstername und längste Dauer. */
const ZAI_WINDOWS = [
  { type: "TOKENS_LIMIT", unit: 3, number: 5, id: "five_hour", maxMs: 5 * HOUR },
  { type: "TIME_LIMIT", unit: 5, number: 1, id: "tools_month", maxMs: 31 * 24 * HOUR },
] as const;
const SLACK_MS = 300_000;

type Reading = Pick<AccountQuotaEntry, "windows" | "balances" | "available" | "error">;
const record = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {});

export function readZai(body: unknown, now: number): Reading {
  const limits = record(record(body).data).limits;
  if (!Array.isArray(limits)) throw new Error("Antwort ohne Kontingentliste");
  const windows: Reading["windows"] = [];
  let doubted = 0;
  for (const raw of limits) {
    const limit = record(raw);
    const kind = ZAI_WINDOWS.find((w) => w.type === limit.type && w.unit === limit.unit && w.number === limit.number);
    if (!kind || typeof limit.percentage !== "number" || limit.percentage < 0) continue;
    const reset = limit.nextResetTime;
    if (typeof reset !== "number" || reset < now - SLACK_MS || reset > now + kind.maxMs + SLACK_MS) {
      doubted += 1;
      continue;
    }
    windows.push({ id: kind.id, utilization: limit.percentage / 100, resetsAt: new Date(reset).toISOString() });
  }
  const error = doubted > 0 ? "Neustartzeit des Anbieters unglaubwürdig, Fenster ausgeblendet" : windows.length === 0 ? "Kein bekanntes Fenster in der Antwort" : null;
  return { windows, balances: [], available: null, error };
}

export function readDeepseek(body: unknown): Reading {
  const answer = record(body);
  const infos = Array.isArray(answer.balance_infos) ? answer.balance_infos.map(record) : [];
  const balances = infos.flatMap((b) => (typeof b.currency === "string" && typeof b.total_balance === "string" ? [{ currency: b.currency, total: b.total_balance }] : []));
  if (balances.length === 0) throw new Error("Antwort ohne Guthaben");
  return { windows: [], balances, available: typeof answer.is_available === "boolean" ? answer.is_available : null, error: null };
}

export function createAccountQuota(sources: readonly AccountSource[], read: AccountFetch, now: () => number = Date.now): AccountQuotaReader {
  const cache = new Map<string, { until: number; entry: Promise<AccountQuotaEntry> }>();
  const last = new Map<string, AccountQuotaEntry>();

  const ask = async (source: AccountSource): Promise<AccountQuotaEntry> => {
    const base = { id: source.id, label: source.label, kind: source.kind };
    try {
      const body = await read(source, PATH[source.kind]);
      const reading = source.kind === "zai" ? readZai(body, now()) : readDeepseek(body);
      const entry = { ...base, ...reading, observedAt: new Date(now()).toISOString() };
      last.set(source.id, entry);
      return entry;
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      const before = last.get(source.id);
      return before ? { ...before, error } : { ...base, observedAt: null, windows: [], balances: [], available: null, error };
    }
  };

  return {
    list: () =>
      Promise.all(
        sources.map((source) => {
          const hit = cache.get(source.id);
          if (hit && hit.until > now()) return hit.entry;
          const slot = { until: Infinity, entry: ask(source) };
          cache.set(source.id, slot);
          void slot.entry.then((e) => { slot.until = now() + (e.error ? RETRY_MS : FRESH_MS); });
          return slot.entry;
        }),
      ),
  };
}
