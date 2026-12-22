import { t } from "../../../shared/i18n/index.ts";
import { useFabric } from "../application/use-fabric.ts";
import { useState } from "preact/hooks";
import { Button, ConfirmDialog } from "../../../shared/ui/index.ts";
import { tFabric } from "../i18n.ts";

/**
 * EPIC-P96 T96.11 / AC-P96-11: Fabric-Projekte — DAG, Budget, Evidence, Blocker,
 * Capture/Sync, Soft-Stop/Resume. LoopPanel bleibt unverändert (Session-Tail).
 */

export function FabricPane() {
  const { projects, selected, selectedId, error, busy, refresh, open, control } = useFabric();
  const [ask, setAsk] = useState<{ body: string; run: () => void } | null>(null);

  return (
    <section class="fabric-pane" data-testid="fabric-pane" aria-label={tFabric("fabric.title")}>
      <header class="fabric-head">
        <h2 style="margin: 0">{tFabric("fabric.title")}</h2>
        <span class="dim">{tFabric("fabric.subtitle")}</span>
        <Button disabled={busy} onClick={() => void refresh()}>
          {t("workspace.refresh")}
        </Button>
      </header>
      {error && (
        <div class="loop-alert bad" role="alert">
          {error}
        </div>
      )}
      {projects.length === 0 ? (
        <div class="ui-card fabric-empty" data-testid="fabric-empty">
          <h3>{tFabric("fabric.empty")}</h3>
          <p class="dim">{tFabric("fabric.explain")}</p>
        </div>
      ) : (
        <ul class="fabric-list" data-testid="fabric-list">
          {projects.map((p) => (
            <li key={p.projectId}>
              <button type="button" class="link-btn" aria-pressed={selectedId === p.projectId} disabled={busy} onClick={() => void open(p.projectId)} data-testid={`fabric-project-${p.projectId}`}>
                {p.projectId}
                <span class="dim">
                {p.phase} · {p.topology}
                {p.paused ? ` · ${tFabric("fabric.paused")}` : ""} · {tFabric("fabric.blockers_n", { n: p.blockerCount })}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {selected && (
        <article class="fabric-detail" data-testid="fabric-detail" aria-label={selected.projectId}>
          <h3>
            {selected.projectId}{" "}
            <span class="dim">
              {selected.phase} · {selected.topology}
              {selected.paused ? ` · ${tFabric("fabric.paused")}` : ""}
            </span>
          </h3>
          <p>{selected.rootIntent}</p>
          <p class="dim" data-testid="fabric-budget">
            {tFabric("fabric.budget_line", {
              agents: selected.budget.root.maxActiveAgents,
              runtime: selected.budget.root.maxRuntimeMinutes,
              left: selected.budget.remainingSpendable?.maxRuntimeMinutes ?? "—",
              reserve: selected.budget.remainingReserveMinutes ?? 0,
            })}
          </p>
          <p class="dim" data-testid="fabric-evidence">
            {tFabric("fabric.evidence_line", {
              total: selected.evidence.counts.total,
              pass: selected.evidence.counts.pass,
              fail: selected.evidence.counts.fail,
              stale: selected.evidence.counts.stale,
            })}
          </p>
          <p class="dim" data-testid="fabric-capture">
            {tFabric("fabric.capture_line", {
              capture: selected.captureSync.captureStatus,
              sync: selected.captureSync.syncStatus,
              entire: selected.captureSync.entireAdapter,
            })}
          </p>
          <div data-testid="fabric-blockers">
            <strong>{tFabric("fabric.blockers")}</strong>
            {selected.blockers.length === 0 ? (
              <p class="dim">{tFabric("fabric.blockers_none")}</p>
            ) : (
              <ul>
                {selected.blockers.map((b, i) => (
                  <li key={`${b.code}-${i}`}>
                    [{b.code}] {b.message}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div data-testid="fabric-dag">
            <strong>{tFabric("fabric.dag")}</strong>
            <ul>
              {selected.dag.map((n) => (
                <li key={n.id}>
                  {n.kind} {n.id}: {n.status}
                  {n.dependsOn.length ? ` ← ${n.dependsOn.join(", ")}` : ""}
                </li>
              ))}
            </ul>
          </div>
          <div class="loop-controls">
            <Button disabled={busy || selected.paused || !!selected.cancelledAt} onClick={() => void control("stop")}>
              {tFabric("fabric.stop")}
            </Button>
            <Button disabled={busy || !selected.paused} onClick={() => void control("resume")}>
              {tFabric("fabric.resume")}
            </Button>
            <Button
              disabled={busy || !!selected.cancelledAt}
              onClick={() =>
                setAsk({
                  body: tFabric("fabric.cancel_q"),
                  run: () => void control("cancel"),
                })
              }
            >
              {tFabric("fabric.cancel")}
            </Button>
          </div>
        </article>
      )}
      <ConfirmDialog
        open={ask !== null}
        onClose={() => setAsk(null)}
        onConfirm={() => {
          const run = ask?.run;
          setAsk(null);
          run?.();
        }}
        title={t("common.confirm_title")}
        body={ask?.body ?? ""}
      />
    </section>
  );
}
