import { PhaseRail } from "./Constellation.tsx";
import { useState } from "preact/hooks";
import { Button, Card, ConfirmDialog } from "../../../shared/ui/index.ts";
import { SwarmBetaLabel } from "./BetaLabel.tsx";
import { useSwarmClient, useSwarms } from "../application/use-swarms.ts";
import type { SwarmClient } from "../application/ports.ts";
import { ago } from "../domain/ago.ts";
import { label, swarmDisplay } from "../domain/status.ts";
import { NewSwarmForm } from "./NewSwarmForm.tsx";
import { StatusDot } from "./StatusDot.tsx";
import { SwarmDetail } from "./SwarmDetail.tsx";
import { tSwarm } from "../i18n.ts";

/**
 * EPIC-P40/EPIC-P60 (ADR-0064, ADR-0077), EPIC-P83 (ADR-0123): Agenten-Swarms
 * (ehemals Agenten-Teams) in der P43-Sprache — Karten je Worker-Task (T60.6),
 * Rückfragen als auffällige Karten über dem Raster (T60.5), K10: letzter Stand
 * mit Zeitstempel offline.
 */
export function SwarmsPane({ initialHash = location.hash }: { initialHash?: string }) {
    const host = new URLSearchParams(initialHash.split("?")[1] ?? "").get("host");
  const hub = useSwarmClient(host);
  return <SwarmsHostPane key={host ?? "self"} hub={hub} initialHash={initialHash} />;
}

const priority = (status: string) => ["awaiting_gate", "running", "planning", "done", "failed", "cancelled"].indexOf(status);

function SwarmsHostPane({
  hub,
  initialHash,
}: {
  hub: SwarmClient;
  initialHash: string;
}) {
  const { swarms, adapters, projects, error, busy, at, offline, refresh, answer, stop, archive, remove } = useSwarms(hub);
  const [selectedId, setSelectedId] = useState<string | null>(() => new URLSearchParams(initialHash.split("?")[1] ?? "").get("swarm"));
  const [showNew, setShowNew] = useState(false);
  const selected = swarms?.find((swarm) => swarm.id === selectedId) ?? null;
  const [showArchive, setShowArchive] = useState(false);
  const archivedCount = swarms?.filter((s) => s.archived).length ?? 0;
  const visible = swarms?.filter((s) => Boolean(s.archived) === showArchive).sort((a, b) => priority(a.status) - priority(b.status)) ?? null;
  const waiting = visible?.filter(s => s.gates.some(g => !g.answeredAt)) ?? [];
  const [stopAsk, setStopAsk] = useState(false);
  const [deleteAsk, setDeleteAsk] = useState(false);
  const cancel = () => {
    if (!selected) return;
    setStopAsk(true);
  };
  const stopSwarm = () => {
    setStopAsk(false);
    if (selected) void stop(selected.id);
  };
  const toggleArchive = () => {
    if (!selected) return;
    // Archiviert verschwindet er aus der aktiven Liste — die Auswahl folgt nicht ins Archiv.
    void archive(selected.id, !selected.archived, (archived) => { if (archived !== showArchive) setSelectedId(null); });
  };
  const deleteSwarm = () => {
    setDeleteAsk(false);
    if (selected) void remove(selected.id, () => setSelectedId(null));
  };

  return (
    <div class="swarms-pane" data-testid="swarms-pane">
      {selected && <button class="sw-back" type="button" onClick={() => setSelectedId(null)}>← {tSwarm("swarm.swarms")}</button>}
      <div class="swarms-list">
        <div class="swarms-list-head">
          <h3>{tSwarm("swarm.swarms")}</h3>
          <SwarmBetaLabel />
          <Button variant={showNew ? "subtle" : "primary"} disabled={offline || busy} onClick={() => setShowNew((v) => !v)}>{showNew ? "Abbrechen" : tSwarm("swarm.new_swarm")}</Button>
        </div>
        {at && !offline && <p class="dim">{tSwarm("swarm.as_of")} {ago(at)}</p>}
        {offline && (
          <p role="status" data-testid="swarms-offline">
            {tSwarm("swarm.offline_last")}{at ? <> {tSwarm("swarm.from_the")} <time dateTime={at}>{new Date(at).toLocaleString("de-DE")}</time></> : ""}{tSwarm("swarm.changes_locked")}
          </p>
        )}
        {error && !offline && <div class="files-error" role="alert">{error}</div>}
        {showNew && (
          <NewSwarmForm
            hub={hub}
            adapters={adapters}
            projects={projects}
            offline={offline}
            onCreated={(swarm) => {
              setShowNew(false);
              setSelectedId(swarm.id);
              void refresh();
            }}
          />
        )}
        {(archivedCount > 0 || showArchive) && (
          <button type="button" class={`swarm-archive-toggle ${showArchive ? "on" : ""}`} aria-pressed={showArchive} onClick={() => { setShowArchive((v) => !v); setSelectedId(null); }}>
            {showArchive ? tSwarm("swarm.back_to_active") : `${tSwarm("swarm.archive_list")} (${archivedCount})`}
          </button>
        )}
        {visible === null ? (
          <div class="ui-empty">{offline ? "Kein gespeicherter Stand vorhanden." : "lade…"}</div>
        ) : visible.length === 0 && showArchive ? (
          <div class="ui-empty">{tSwarm("swarm.archive_empty")}</div>
        ) : visible.length === 0 ? (
          <Card data-testid="swarms-empty">
            <h3>{tSwarm("swarm.no_swarms")}</h3>
            <p class="dim">{tSwarm("swarm.swarm_explain")}</p>
          </Card>
        ) : (
          <ul>
            {waiting.length > 0 && <li class="sw-turn">{tSwarm("swarm.turn")} · {waiting.length}</li>}
            {/* Stabile Keys je Swarm-ID: Poll-Aktualisierung ohne Flackern (K2). */}
            {visible.map((swarm) => {
              const done = swarm.tasks.filter((task) => task.status === "done").length;
              const gates = swarm.gates.filter(g => !g.answeredAt);
              const gate = gates.length === 1 ? gates[0] : undefined;
              return (
                <li key={swarm.id} class={gates.length ? "sw-call" : ""}>
                  <button type="button" aria-pressed={swarm.id === selectedId} class={`card swarm-row ${swarm.id === selectedId ? "active" : ""}`} data-testid="swarm-row" onClick={() => setSelectedId(swarm.id)}>
                    <span class="row">
                      <strong class="session-title">{swarm.title}</strong>
                      <span><StatusDot {...swarmDisplay(swarm.status)} label={false} /> {label(swarm.status)}</span>
                    </span>
                    <span class="session-where dim">{swarm.project || "—"} · {swarm.tasks.length > 0 && `${done} ${tSwarm("swarm.of")} ${swarm.tasks.length} ${tSwarm("swarm.finished")} · `} {swarm.frame.adapters.join(", ")}</span>
                    {swarm.tasks.length > 0 && <progress aria-label={tSwarm("swarm.done_frag")} value={done} max={swarm.tasks.length} />}
                    <PhaseRail swarm={swarm} />
                    {gates.length > 1 && <strong>{gates.length} {tSwarm("swarm.questions")} →</strong>}
                    <span class="session-ago dim">{ago(swarm.createdAt)}</span>
                  </button>
                  {gate && <div class="swarm-gate-actions">
                    <p>{gate.question}</p>
                    {gate.options.map(opt => <Button key={opt.label} disabled={offline || busy}
                      onClick={() => void answer(swarm.id, gate.id, opt.label)}>{opt.label}</Button>)}
                  </div>}
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {selected && (
        <SwarmDetail swarm={selected} onAnswer={(gateId, label) => void answer(selected.id, gateId, label)} onCancel={cancel} onArchive={toggleArchive} onDelete={() => setDeleteAsk(true)} busy={busy} offline={offline} />
      )}
      <ConfirmDialog
        open={deleteAsk}
        onClose={() => setDeleteAsk(false)}
        onConfirm={deleteSwarm}
        title={tSwarm("swarm.delete")}
        body={tSwarm("swarm.delete_q")}
        danger
        confirmLabel={tSwarm("swarm.delete")}
      />
      <ConfirmDialog
        open={stopAsk}
        onClose={() => setStopAsk(false)}
        onConfirm={stopSwarm}
        title={tSwarm("swarm.stop_swarm")}
        body={tSwarm("swarm.stop_swarm_q")}
        danger
        confirmLabel={tSwarm("swarm.stop_swarm")}
      />
    </div>
  );
}
