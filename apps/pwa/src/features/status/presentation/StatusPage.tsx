import { t } from "../../../shared/i18n/index.ts";
import { useEffect, useState } from "preact/hooks";
import type { DeploymentIdentity, HarnessInventoryEntry } from "@ancientvoid/contracts";
import { featureChipKeys, toolGateKey } from "../domain/harness-features.ts";
import { formatWindow } from "../application/format-window.ts";
import type { StatusAdapterInfo, StatusAdapterUsage, StatusClient } from "../application/ports.ts";
import { tStatus } from "../i18n.ts";
import { Card, EmptyState } from "../../../shared/ui/index.ts";

let statusApi: StatusClient | null = null;

/** Wird von createStatusFeature / wire gesetzt. */
export function setStatusApi(api: StatusClient): void {
  statusApi = api;
}

function api(): StatusClient {
  if (!statusApi) throw new Error("status: API nicht verdrahtet");
  return statusApi;
}

/**
 * Real user feedback (2026-09-19): the Dashboard used to open with 7-8
 * lines of adapter/quota text before any session ever appeared — on a
 * real small phone screen that's most of the first screenful, and most
 * lines just repeat "unbekannt (Adapter meldet kein Kontingent)" for
 * adapters that were never going to report a quota in the first place.
 * Moved here, its own page, with room to actually show something useful
 * per provider (capabilities, version) instead of one repetitive line.
 */
export function StatusPage({
  adapters,
  usage,
}: {
  adapters: StatusAdapterInfo[];
  usage: Record<string, StatusAdapterUsage>;
}) {
  if (adapters.length === 0) return <EmptyState text={t("common.loading")} />;
  return (
    <div class="status-page">
      <DeploymentCard />
      {adapters.map((a) => (
        <ProviderCard key={a.id} adapter={a} usage={usage[a.id]} />
      ))}
      <InventoryCard />
    </div>
  );
}

function DeploymentCard() {
  const [deployment, setDeployment] = useState<DeploymentIdentity | null>(null);
  useEffect(() => {
    let alive = true;
    void api()
      .health()
      .then((health) => {
        if (alive) setDeployment(health.deployment ?? null);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  if (!deployment) return null;
  const short = (sha: string | null) => sha?.slice(0, 8) ?? tStatus("status.unknown");
  return (
    <Card aria-label={tStatus("status.deployed_build")}>
      <strong>{tStatus("status.deployed_build")}</strong>
      <p>
        {tStatus("status.hub_colon")} <code>{short(deployment.runtimeSha)}</code>{" "}
        {tStatus("status.pwa_colon")} <code>{short(deployment.pwaSha)}</code>{" "}
        {tStatus("status.checkout_colon")} <code>{short(deployment.checkoutSha)}</code>
      </p>
      <p>
        {deployment.consistent === true
          ? tStatus("status.same_build")
          : deployment.consistent === false
            ? tStatus("status.build_pending")
            : tStatus("status.build_unknown")}
      </p>
    </Card>
  );
}

const SUPPORT_LABEL: Record<HarnessInventoryEntry["discovery"], string> = {
  verified: tStatus("status.occupied"),
  "implemented-unverified": tStatus("status.built_unverified"),
  missing: tStatus("status.missing"),
  blocked: tStatus("status.blocked"),
};

/** T5.1 / ADR-0012: which harness is installed and what the hub can honestly
 * do with it — probed versions, never guessed. */
function InventoryCard() {
  const [items, setItems] = useState<HarnessInventoryEntry[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api()
      .inventory()
      .then((res) => setItems(res.items))
      .catch((err) =>
        setError(err instanceof Error ? err.message : tStatus("status.inventory_unreachable")),
      );
  }, []);
  return (
    <Card>
      <div class="provider-card-head">
        <strong>{tStatus("status.harness_inventory")}</strong>
      </div>
      {error && <div class="dim">{error}</div>}
      {!items && !error && <div class="dim">{t("common.loading")}</div>}
      {items && (
        <div class="table-scroll">
          <table class="inventory-table">
            <thead>
              <tr>
                <th>{tStatus("status.harness")}</th>
                <th>{tStatus("status.version")}</th>
                <th>{tStatus("status.discovery")}</th>
                <th>{tStatus("status.resume")}</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id} title={item.evidence}>
                  <td>{item.id}</td>
                  <td class="mono">{item.version ?? tStatus("status.not_installed")}</td>
                  <td class={`support ${item.discovery}`}>{SUPPORT_LABEL[item.discovery]}</td>
                  <td class={`support ${item.resume}`}>{SUPPORT_LABEL[item.resume]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function ProviderCard({ adapter, usage }: { adapter: StatusAdapterInfo; usage?: StatusAdapterUsage }) {
  const caps = adapter.capabilities;
  return (
    <Card class="provider-card">
      <div class="provider-card-head">
        <strong>{adapter.id}</strong>
        <span class="dim">v{adapter.version}</span>
      </div>
      <div class="provider-card-chips">
        {featureChipKeys(caps.features).map((key) => (
          <span key={key} class="ui-chip subtle">
            {tStatus(key)}
          </span>
        ))}
        {caps.reasoning && <span class="ui-chip subtle">{tStatus("status.reasoning")}</span>}
        {caps.cost && <span class="ui-chip subtle">{tStatus("status.costs")}</span>}
      </div>
      <div class={caps.features.toolGate === "bypass" ? "tool-gate warn" : "tool-gate dim"}>
        {tStatus(toolGateKey(caps.features.toolGate))}
      </div>
      <div class="dim">{quotaLine(usage)}</div>
    </Card>
  );
}

/** R9.7: `supported:false` reads as "dieser Adapter meldet grundsätzlich
 * kein Kontingent" (a real, verified capability absence) — short, once,
 * never the same explanatory sentence repeated per adapter like the old
 * Dashboard row did. */
function quotaLine(usage: StatusAdapterUsage | undefined): string {
  if (!usage || !usage.supported) return tStatus("status.no_quota_signal");
  if (usage.quota === null) return tStatus("status.quota_no_report");
  const windows = usage.quota.windows.map(formatWindow).join(" · ");
  const overage =
    usage.quota.overageAvailable === false
      ? ` · ${usage.quota.overageBlockedReason ?? tStatus("status.no_credit")}`
      : "";
  return `${tStatus("status.quota_prefix")} ${windows}${overage}`;
}
