import { t } from "../../../shared/i18n/index.ts";
import { useState } from "preact/hooks";
import { useDiscovery } from "../application/use-discovery.ts";
import type { DiscoveredSession, DiscoveryOpenedSession } from "../application/ports.ts";
import {
  adapterCounts,
  filterDiscovery,
  groupDiscovery,
  stateCounts,
  type DiscoveryState,
} from "../domain/groups.ts";
import { observedAgo } from "../domain/observed.ts";
import { Button, Chip, EmptyState } from "../../../shared/ui/index.ts";
import { DiscoveredRow } from "./DiscoveredRow.tsx";
import { tDiscovery } from "../i18n.ts";

const KPI: { state: DiscoveryState; label: string }[] = [
  { state: "live", label: "Läuft gerade" },
  { state: "resumable", label: "Fortsetzbar" },
  { state: "observed", label: "Nur beobachtet" },
  { state: "hub", label: "Im Hub" },
];

/**
 * T5.3 / AC-P5-1: every session the hub knows or found read-only in
 * provider files, deduplicated by host + provider + native id on the hub.
 * Hub sessions open as usual; external ones are observe-only. Grouped by
 * project, collapsible — the newest project is expanded, the rest folded.
 */
export function DiscoveryPane({ onOpen }: { onOpen: (session: DiscoveryOpenedSession) => void }) {
  const [query, setQuery] = useState("");
  const { items, cursor, error, busy, registered, load, open, adopt, mirror } = useDiscovery(query, onOpen);

  const [stateFilter, setStateFilter] = useState<DiscoveryState | null>(null);
  const [adapterFilter, setAdapterFilter] = useState<ReadonlySet<string>>(new Set());
  const shown = filterDiscovery(items ?? [], { state: stateFilter, adapters: adapterFilter });
  const groups = groupDiscovery(shown);
  const toggleAdapter = (adapter: string) =>
    setAdapterFilter((prev) => {
      const next = new Set(prev);
      if (!next.delete(adapter)) next.add(adapter);
      return next;
    });

  if (items === null) return <EmptyState text={error || "lade…"} />;
  const searching = query.trim() !== "";
  const unsupported = items.filter((i) => i.status === "unsupported-format").length;
  const counts = stateCounts(items);

  return (
    <div class="discovery">
      <input
        class="discovery-search"
        type="search"
        placeholder={tDiscovery("discovery.search_sessions_hint")}
        aria-label={tDiscovery("discovery.search_sessions")}
        value={query}
        onInput={(e) => setQuery((e.currentTarget as HTMLInputElement).value)}
      />
      <div class="discovery-kpis" role="group" aria-label={tDiscovery("discovery.filter_state")}>
        {KPI.map(({ state, label }) => (
          <button
            key={state}
            type="button"
            class={`discovery-kpi state-${state}`}
            aria-pressed={stateFilter === state}
            onClick={() => setStateFilter(stateFilter === state ? null : state)}
          >
            <span class="discovery-kpi-count">{counts[state]}</span>
            <span class="discovery-kpi-label">{label}</span>
          </button>
        ))}
      </div>
      <div class="discovery-providers" role="group" aria-label={tDiscovery("discovery.filter_provider")}>
        {adapterCounts(items).map(({ adapter, count }) => (
          <Chip key={adapter} aria-pressed={adapterFilter.has(adapter)} onClick={() => toggleAdapter(adapter)} active={adapterFilter.has(adapter)}>
            {adapter} <span class="dim">{count}</span>
          </Chip>
        ))}
      </div>
      <div class="dashboard-summary dim">
        <span>{stateFilter || adapterFilter.size > 0 ? `${shown.length} von ${items.length} gefunden` : `${items.length} gefunden`}</span>
        {unsupported > 0 && (
          <span class="badge risk-destructive">
            {unsupported} {tDiscovery("discovery.unknown_format")}
          </span>
        )}
      </div>
      {error && <div class="reply-error">{error}</div>}
      {items.length === 0 && <div class="ui-empty">{searching ? "keine Session passt zur Suche" : "keine Sessions gefunden"}</div>}
      {items.length > 0 && shown.length === 0 && <div class="ui-empty">{tDiscovery("discovery.no_match")}</div>}
      {groups.map((group, i) => (
        <details key={`${group.project}|${searching}`} class="project-tile" open={(i === 0 && !group.temporary) || searching}>
          <summary class="project-tile-header">
            <span class="project-tile-name">{group.project}</span>
            <span class="dim">
              {group.total} {t("common.session_cap")}
              {group.total === 1 ? "" : "en"} {tDiscovery("discovery.last_frag")} {observedAgo(group.newestAt)}
            </span>
          </summary>
          <div class="discovery-grid">
            {group.sessions.map((s) => {
              const row = (x: DiscoveredSession) => (
                <DiscoveredRow
                  key={`${x.hostId}|${x.adapter}|${x.nativeSessionId ?? x.hubSessionId}`}
                  item={x}
                  onOpen={open}
                  onAdopt={registered === null || registered.has(x.adapter) ? adopt : undefined}
                  onMirror={x.adapter === "opencode" ? mirror : undefined}
                />
              );
              const subs = (s.nativeSessionId && group.subagents[s.nativeSessionId]) || [];
              return (
                <div key={`${s.hostId}|${s.adapter}|${s.nativeSessionId ?? s.hubSessionId}`} class="discovery-thread">
                  {row(s)}
                  {subs.length > 0 && (
                    <details class="discovery-subagents">
                      <summary class="dim">
                        {subs.length} {tDiscovery("discovery.subagent")}
                        {subs.length === 1 ? "" : "en"}
                      </summary>
                      {subs.map(row)}
                    </details>
                  )}
                </div>
              );
            })}
          </div>
        </details>
      ))}
      {cursor !== null && (
        <Button disabled={busy} onClick={() => void load(cursor)} class={busy ? "busy" : undefined}>
          {busy ? "lädt…" : "Mehr laden"}
        </Button>
      )}
    </div>
  );
}
