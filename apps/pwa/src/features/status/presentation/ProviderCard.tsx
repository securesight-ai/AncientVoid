import { Button, Card } from "../../../shared/ui/index.ts";
import { fmtDateTime } from "../../../shared/i18n/format.ts";
import type { StatusAdapterInfo } from "../application/ports.ts";
import { featureChipKeys, toolGateKey } from "../domain/harness-features.ts";
import type { FactField, FactState, ProviderEntry, ProviderFact, ProviderKind, Verdict } from "../application/provider-facts.ts";
import { t, tStatus, type StatusI18nKey } from "../i18n.ts";
import { QuotaMeter } from "./QuotaMeter.tsx";

const FIELD: Record<FactField, StatusI18nKey> = { reach: "status.field_reach", auth: "status.field_auth", models: "status.field_models", quota: "status.field_quota", power: "status.field_power" };
const STATE: Record<FactState, StatusI18nKey> = {
  ok: "status.state_ok", warn: "status.state_warn", bad: "status.state_bad", stale: "status.state_stale", unknown: "status.state_unknown", unsupported: "status.state_unsupported", loading: "status.state_loading",
};
const KIND: Record<ProviderKind, StatusI18nKey> = { program: "status.kind_program", endpoint: "status.kind_endpoint", engine: "status.kind_engine", account: "status.kind_quota_account" };
const VERDICT: Record<Verdict, { text: StatusI18nKey; tone: string }> = {
  ready: { text: "status.verdict_ready", tone: "ui-chip--ok" },
  reachable: { text: "status.verdict_reachable", tone: "ui-chip--ok" },
  auth: { text: "status.verdict_auth", tone: "ui-chip--err" },
  down: { text: "status.verdict_down", tone: "ui-chip--err" },
  empty: { text: "status.verdict_empty", tone: "ui-chip--err" },
  stale: { text: "status.verdict_stale", tone: "ui-chip--warn" },
  unchecked: { text: "status.verdict_unchecked", tone: "" },
  loading: { text: "status.verdict_loading", tone: "" },
};
const PERIOD: Record<string, StatusI18nKey> = { five_hour: "status.period_five_hour", seven_day: "status.period_seven_day", tools_month: "status.period_tools_month" };

const stamp = (iso: string) => fmtDateTime(iso, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/** Alter einer Messung; nach zwei Tagen sagt das Datum mehr als die Stundenzahl. */
function ago(iso: string, now: number): string {
  const minutes = Math.floor((now - Date.parse(iso)) / 60_000);
  if (minutes < 1) return t("time.now");
  if (minutes < 60) return t("time.minutes_ago", { n: minutes });
  return minutes < 2880 ? t("time.hours_ago", { n: Math.floor(minutes / 60) }) : stamp(iso);
}

/** Ein Anbieter kann mehrere Kontingentfenster melden. */
const factKey = (fact: ProviderFact) => `${fact.field}:${fact.period ?? ""}`;
const period = (id: string) => (PERIOD[id] ? tStatus(PERIOD[id]) : id);

export function ProviderCard({ entry, now, checkModels, disabled }: { checkModels: (id: string) => void; disabled: boolean; entry: ProviderEntry<StatusAdapterInfo>; now: number }) {
  const { adapter } = entry;
  const verdict = VERDICT[entry.verdict];
  const gate = adapter?.capabilities.features.toolGate;
  return (
    <Card class="provider-card" data-testid="provider-card" data-provider={entry.key} data-verdict={entry.verdict}>
      <div class="provider-card-head">
        <div>
          <strong>{entry.name}</strong>
          <span class="dim">{entry.harness ? tStatus("status.kind_account", { harness: entry.harness }) : tStatus(KIND[entry.kind])}</span>
        </div>
        <span class={`ui-chip ui-chip--static ${verdict.tone}`} data-testid="provider-verdict">{tStatus(verdict.text)}</span>
      </div>
      {adapter && <Button disabled={disabled} onClick={() => checkModels(adapter.id)}>{tStatus("status.check_models")}</Button>}
      <dl class="provider-facts">
        {entry.facts.map((fact) => (
          <div key={factKey(fact)} class="provider-fact" data-field={fact.field} data-state={fact.state}>
            <dt>{tStatus(FIELD[fact.field])}</dt>
            <dd>
              <span>{fact.period ? `${period(fact.period)}: ` : ""}{tStatus(fact.text, fact.params)}</span>
              {fact.at && <span class="dim">{fact.state === "stale" ? `${tStatus("status.state_stale")} · ` : ""}{ago(fact.at, now)}</span>}
              <QuotaMeter fact={fact} now={now} />
            </dd>
          </div>
        ))}
      </dl>
      {gate === "bypass" && <div class="tool-gate warn">{tStatus(toolGateKey(gate))}</div>}
      <details class="provider-more">
        <summary>{tStatus("status.origin")}</summary>
        <OriginTable facts={entry.facts} now={now} />
        {adapter && (
          <div class="provider-card-chips">
            <span class="ui-chip subtle">{tStatus("status.adapter_version", { version: adapter.version })}</span>
            {featureChipKeys(adapter.capabilities.features).map((key) => <span key={key} class="ui-chip subtle">{tStatus(key)}</span>)}
            {adapter.capabilities.reasoning && <span class="ui-chip subtle">{tStatus("status.reasoning")}</span>}
            {adapter.capabilities.cost && <span class="ui-chip subtle">{t("status.costs")}</span>}
            {gate && gate !== "bypass" && <span class="ui-chip subtle">{tStatus(toolGateKey(gate))}</span>}
          </div>
        )}
      </details>
    </Card>
  );
}

/** Prüftabelle: je Angabe Quelle, Einheit, Zeitraum, Abrufzeit und Gültigkeit. Zeigt nie Adressen oder Schlüssel. */
function OriginTable({ facts, now }: { facts: ProviderFact[]; now: number }) {
  const heads = (["status.col_field", "status.col_state", "status.col_source", "status.col_unit", "status.col_period", "status.col_at", "status.col_until"] as const).map((key) => tStatus(key));
  return (
    <table class="provider-origin" data-testid="provider-origin">
      <thead><tr>{heads.map((head) => <th key={head} scope="col">{head}</th>)}</tr></thead>
      <tbody>
        {facts.map((fact) => {
          const cells = [
            tStatus(STATE[fact.state]),
            tStatus(fact.source),
            fact.unit ? tStatus(fact.unit) : "–",
            fact.period ? period(fact.period) : "–",
            fact.at ? `${stamp(fact.at)} (${ago(fact.at, now)})` : tStatus("status.never"),
            fact.until ? stamp(fact.until) : "–",
          ];
          return (
            <tr key={factKey(fact)}>
              <th scope="row">{tStatus(FIELD[fact.field])}</th>
              {cells.map((cell, i) => <td key={heads[i + 1]} data-label={heads[i + 1]} data-empty={cell === "–" || undefined}>{cell}</td>)}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
