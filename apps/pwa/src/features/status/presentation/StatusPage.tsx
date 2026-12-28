import type { HarnessInventoryEntry } from "@ancientvoid/contracts";
import { Button, Card, EmptyState } from "../../../shared/ui/index.ts";
import { fmtDateTime } from "../../../shared/i18n/format.ts";
import { useDeployment } from "../application/use-status-data.ts";
import { useProviders, type SourceName } from "../application/use-providers.ts";
import type { StatusAdapterInfo, StatusAdapterUsage } from "../application/ports.ts";
import { providerCounts, type Sourced } from "../application/provider-facts.ts";
import { t, tStatus, type StatusI18nKey } from "../i18n.ts";
import { ProviderCard } from "./ProviderCard.tsx";

const SOURCE_NAME: Record<SourceName, StatusI18nKey> = {
  inventory: "status.source_probe",
  endpoints: "status.source_settings",
  engines: "status.source_engine", accounts: "status.source_account",
};

/**
 * EPIC-P128 T128.7: Ein Eintrag je Anbieter, Konto und Rechner. Was Handeln braucht, steht oben.
 * Fällt eine Quelle aus, bleibt die Liste stehen und sagt, welche Quelle fehlt (AC-P128-5).
 */
export function StatusPage({ adapters, usage, connected, asOf, host }: {
  adapters: StatusAdapterInfo[];
  usage: Record<string, StatusAdapterUsage>;
  connected: boolean;
  /** Stand der Hub-Daten, wenn die Verbindung fehlt. */
  asOf: number | null;
  /** Dieser Hub: Teil der Kennung, damit dasselbe Konto auf zwei Rechnern nicht verschmilzt. */
  host: string;
}) {
  const { providers, unused, inventory, failed, busy, refresh, checkModels, checking, now, loading } = useProviders(adapters, usage, host, connected);
  const counts = providerCounts(providers);
  return (
    <div class="status-page">
      <header class="provider-summary" data-testid="provider-summary">
        <div>
          <strong>{tStatus("status.summary_total", { n: counts.total })}</strong>
          <span class="dim">{tStatus("status.summary_parts", { ready: counts.ready, check: counts.check, open: counts.open })}{host ? ` · ${host}` : ""}</span>
        </div>
        <Button disabled={busy || !connected} onClick={() => void refresh()}>{tStatus("status.recheck")}</Button>
      </header>
      {!connected && <p class="provider-notice" role="status" data-testid="provider-offline">{asOf ? tStatus("status.offline_as_of", { time: fmtDateTime(asOf) }) : tStatus("status.offline")}</p>}
      {connected && failed.length > 0 && <p class="provider-notice" role="status" data-testid="provider-failed">{tStatus("status.sources_failed", { names: failed.map((name) => tStatus(SOURCE_NAME[name])).join(", ") })}</p>}
      {providers.length > 0
        ? <div class="provider-grid">{providers.map((entry) => <ProviderCard key={entry.key} entry={entry} now={now} checkModels={checkModels} disabled={checking || busy || !connected} />)}</div>
        : connected && loading
          ? <EmptyState text={t("common.loading")} />
          : <EmptyState icon={<span class="brand-cube brand-cube--large" />} text={connected ? tStatus("status.none_configured") : tStatus("status.offline")} />}
      <details class="provider-missing">
        <summary>{tStatus("status.missing_title")}</summary>
        <p>{tStatus("status.missing_help")}</p>
        {unused.length > 0 && <p data-testid="provider-unused">{tStatus("status.missing_unused", { names: unused.map((item) => item.id).join(", ") })}</p>}
      </details>
      <InventoryCard inventory={inventory} />
      <DeploymentCard />
    </div>
  );
}

function DeploymentCard() {
  const deployment = useDeployment();
  if (!deployment) return null;
  const short = (sha: string | null) => sha?.slice(0, 8) ?? t("status.unknown");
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
function InventoryCard({ inventory }: { inventory: Sourced<HarnessInventoryEntry[]> }) {
  return (
    <Card>
      <div class="provider-card-head">
        <strong>{tStatus("status.harness_inventory")}</strong>
      </div>
      {inventory.state === "idle" && <p class="dim">{tStatus("status.inventory_idle")}</p>}
      {inventory.state === "failed" && <div class="dim">{tStatus("status.inventory_unreachable")}</div>}
      {inventory.state === "loading" && <div class="dim">{t("common.loading")}</div>}
      {inventory.state === "ok" && (
        <div class="table-scroll">
          <table class="inventory-table">
            <thead>
              <tr>
                <th>{t("status.harness")}</th>
                <th>{tStatus("status.version")}</th>
                <th>{tStatus("status.discovery")}</th>
                <th>{tStatus("status.resume")}</th>
              </tr>
            </thead>
            <tbody>
              {inventory.value.map((item) => (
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
