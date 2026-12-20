import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { Swarm } from "@ancientvoid/contracts";
import { Button, Card, ConfirmDialog } from "../../../shared/ui/index.ts";
import type { SwarmFrame } from "../application/frame.ts";
import { useSwarmFrame } from "../application/frame-context.ts";
import type { SwarmAdapterInfo, SwarmProject } from "../application/ports.ts";
import { ago } from "../domain/ago.ts";
import { swarmDisplay } from "../domain/status.ts";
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
  const swarmFrame = useSwarmFrame();
  const host = new URLSearchParams(initialHash.split("?")[1] ?? "").get("host");
  const api = useMemo(() => swarmFrame.api.forHost(host), [host]);
  return <SwarmsHostPane key={host ?? "self"} api={api} initialHash={initialHash} />;
}

function SwarmsHostPane({
  api,
  initialHash,
}: {
  api: ReturnType<SwarmFrame["api"]["forHost"]>;
  initialHash: string;
}) {
  const swarmFrame = useSwarmFrame();
  const [swarms, setSwarms] = useState<Swarm[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(() => new URLSearchParams(initialHash.split("?")[1] ?? "").get("swarm"));
  const [adapters, setAdapters] = useState<SwarmAdapterInfo[]>([]);
  const [projects, setProjects] = useState<SwarmProject[]>([]);
  const [showNew, setShowNew] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  /** K10: letzter erfolgreicher Stand + Offline-Erkennung (Navigator + zwei fehlgeschlagene Polls). */
  const [at, setAt] = useState("");
  const [online, setOnline] = useState(navigator.onLine);
  const failedPolls = useRef(0);
  const [hostDown, setHostDown] = useState(false);
  const offline = !online || hostDown;

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setInterval> | undefined;
    const cache = swarmFrame.cache;
    void cache.key(api.swarmsScope).then((key) => {
      if (!alive) return;
      // K10: gespeicherter Stand sofort zeigen, dann online auffrischen.
      const cached = cache.read(key);
      if (cached) {
        setSwarms(cached.list);
        setAt(cached.at);
      }
      let pending = false;
      const tick = async () => {
        if (pending || !alive) return;
        pending = true;
        try {
          const list = await api.swarmList();
          if (!alive) return;
          failedPolls.current = 0;
          setHostDown(false);
          setSwarms(list);
          const fetchedAt = new Date().toISOString();
          setAt(fetchedAt);
          setError("");
          cache.write(key, { at: fetchedAt, list });
        } catch (err) {
          if (!alive) return;
          // BUG-0045-Muster: erst der zweite Fehlversuch in Folge gilt als Ausfall.
          failedPolls.current++;
          if (failedPolls.current >= 2) setHostDown(true);
          setError(err instanceof Error ? err.message : "Abruf fehlgeschlagen");
        } finally {
          pending = false;
        }
      };
      void tick();
      timer = setInterval(tick, 3000);
    }).catch((err) => {
      if (alive) setError(String(err));
    });
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [api]);

  useEffect(() => {
    let alive = true;
    void api.adapters().then((a) => alive && setAdapters(a)).catch(() => {});
    void api.projects().then((p) => alive && setProjects(p.projects)).catch(() => {});
    return () => {
      alive = false;
    };
  }, [api]);

  const selected = swarms?.find((swarm) => swarm.id === selectedId) ?? null;
  const [showArchive, setShowArchive] = useState(false);
  const archivedCount = swarms?.filter((s) => s.archived).length ?? 0;
  const visible = swarms?.filter((s) => Boolean(s.archived) === showArchive) ?? null;

  const refresh = async () => {
    try {
      const list = await api.swarmList();
      failedPolls.current = 0;
      setHostDown(false);
      const fetchedAt = new Date().toISOString();
      setAt(fetchedAt);
      setSwarms(list);
      void swarmFrame.cache.key(api.swarmsScope).then((key) => swarmFrame.cache.write(key, { at: fetchedAt, list })).catch(() => {});
    } catch {
      // Der nächste Poll-Tick übernimmt es.
    }
  };

  const answer = async (gateId: string, answerLabel: string) => {
    if (!selected) return;
    setBusy(true);
    try {
      const swarm = await api.swarmAnswer(selected.id, gateId, answerLabel);
      setSwarms((prev) => (prev ? prev.map((row) => (row.id === swarm.id ? swarm : row)) : prev));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Antwort fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  };

  const [stopAsk, setStopAsk] = useState(false);
  const cancel = () => {
    if (!selected) return;
    setStopAsk(true);
  };
  const stopSwarm = async () => {
    setStopAsk(false);
    if (!selected) return;
    setBusy(true);
    try {
      const swarm = await api.swarmCancel(selected.id, "Vom Nutzer gestoppt");
      setSwarms((prev) => (prev ? prev.map((row) => (row.id === swarm.id ? swarm : row)) : prev));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Abbruch fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  };

  const archive = async () => {
    if (!selected) return;
    const archived = !selected.archived;
    setBusy(true);
    try {
      const swarm = await api.swarmArchive(selected.id, archived);
      setSwarms((prev) => (prev ? prev.map((row) => (row.id === swarm.id ? swarm : row)) : prev));
      // Archiviert verschwindet er aus der aktiven Liste — die Auswahl folgt nicht ins Archiv.
      if (archived !== showArchive) setSelectedId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Archivieren fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  };

  const [deleteAsk, setDeleteAsk] = useState(false);
  const deleteSwarm = async () => {
    setDeleteAsk(false);
    if (!selected) return;
    const id = selected.id;
    setBusy(true);
    try {
      await api.swarmDelete(id);
      setSelectedId(null);
      setSwarms((prev) => (prev ? prev.filter((row) => row.id !== id) : prev));
      void refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Löschen fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div class="swarms-pane" data-testid="swarms-pane">
      <div class="swarms-list">
        <div class="swarms-list-head">
          <h3>{tSwarm("swarm.swarms")}</h3>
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
            api={api}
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
          <ul >
            {/* Stabile Keys je Swarm-ID: Poll-Aktualisierung ohne Flackern (K2). */}
            {visible.map((swarm) => {
              const done = swarm.tasks.filter((task) => task.status === "done").length;
              return (
                <li key={swarm.id}>
                  <button type="button" aria-pressed={swarm.id === selectedId} class={`card swarm-row ${swarm.id === selectedId ? "active" : ""}`} data-testid="swarm-row" onClick={() => setSelectedId(swarm.id)}>
                    <span class="row">
                      <strong class="session-title">{swarm.title}</strong>
                      <StatusDot {...swarmDisplay(swarm.status)} label={false} />
                    </span>
                    <span class="session-where dim">{swarm.project || "—"} · {done}/{swarm.tasks.length} {tSwarm("swarm.done_frag")} {swarm.frame.adapters.join(", ")}</span>
                    {swarm.tasks.length > 0 && <progress aria-label={tSwarm("swarm.done_frag")} value={done} max={swarm.tasks.length} />}
                    <span class="session-ago dim">{ago(swarm.createdAt)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {selected && (
        <SwarmDetail swarm={selected} onAnswer={answer} onCancel={cancel} onArchive={() => void archive()} onDelete={() => setDeleteAsk(true)} busy={busy} offline={offline} />
      )}
      <ConfirmDialog
        open={deleteAsk}
        onClose={() => setDeleteAsk(false)}
        onConfirm={() => void deleteSwarm()}
        title={tSwarm("swarm.delete")}
        body={tSwarm("swarm.delete_q")}
        danger
        confirmLabel={tSwarm("swarm.delete")}
      />
      <ConfirmDialog
        open={stopAsk}
        onClose={() => setStopAsk(false)}
        onConfirm={() => void stopSwarm()}
        title={tSwarm("swarm.stop_swarm")}
        body={tSwarm("swarm.stop_swarm_q")}
        danger
        confirmLabel={tSwarm("swarm.stop_swarm")}
      />
    </div>
  );
}
