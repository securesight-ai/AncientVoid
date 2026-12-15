import { t } from "../../../shared/i18n/index.ts";
import { useEffect, useState } from "preact/hooks";
import type { LoopInfo, SteerInput } from "@ancientvoid/contracts";
import { Button, ConfirmDialog } from "../../../shared/ui/index.ts";
import type { LoopSessionApi, LoopsClient } from "../application/ports.ts";
import { loopLiveText, loopPaused, type LoopView } from "../domain/loop-view.ts";
import { FactoryBlock } from "./FactoryBlock.tsx";
import { LoopBadge } from "./LoopBadge.tsx";
import { LoopLive } from "./LoopLive.tsx";
import { GATE_STATE, LoopSteps } from "./LoopSteps.tsx";
import { LoopTasks } from "./LoopTasks.tsx";
import { tLoops } from "../i18n.ts";

/** Die Uhr des Panels: tickt nur, solange eine Zeit angezeigt wird. */
function useNow(everyMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (everyMs <= 0) return;
    const timer = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(timer);
  }, [everyMs]);
  return now;
}

/**
 * EPIC-P19 T19.6: das Loop-Panel einer Session. Zeigt nur, was der Loop gemeldet hat (Fortschritt, Gate, Halt,
 * Störungen, Bericht), und bietet nur die Befehle an, die der Connector kann. Eine Betriebsart mit Außenwirkung
 * wird vor dem Wechsel bestätigt.
 *
 * BUG-0347: dazu immer die laufende Tätigkeit (`LoopLive`), die Schritte und die Aufgaben von Anfang an.
 */
export function LoopPanel({
  sessionId,
  adapter,
  view,
  sessionStatus,
  disabled,
  api,
  client,
  onError,
  factory,
  hostId,
}: {
  sessionId: string;
  adapter: string;
  view: LoopView;
  /** Hub-Status der Session: Parken trifft den Loop, auch wenn er es noch nicht gemeldet hat (BUG-0348). */
  sessionStatus?: string;
  disabled: boolean;
  api: LoopSessionApi;
  client: LoopsClient;
  onError: (message: string) => void;
  /** EPIC-P26: Verknüpfung dieser Session mit dem Factory-Treiber, aus `factory.linkage` gelesen. */
  factory?: { role: string; partner: string } | null;
  hostId?: string | null;
}) {
  const loopId = adapter.replace(/^loop:/, "");
  const [info, setInfo] = useState<LoopInfo | null>(null);
  useEffect(() => {
    let live = true;
    client
      .loops()
      .then((all) => live && setInfo(all.find((l) => l.id === loopId) ?? null))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [client, loopId]);

  const caps = info?.capabilities ?? null;
  // Bestätigungs-Modal statt Browser-confirm(): die ausstehende Aktion wartet
  // auf die Antwort (question für Factory-Befehle, Betriebsart für risky Modes).
  const [ask, setAsk] = useState<{ body: string; title: string; run: () => void } | null>(null);
  const send = async (input: SteerInput) => {
    try {
      const ack = await api.steer(sessionId, input);
      if (!ack.ok) onError(ack.detail ?? "Der Loop hat den Befehl abgelehnt.");
    } catch (err) {
      onError(err instanceof Error ? err.message : "Befehl fehlgeschlagen.");
    }
  };
  const changeMode = (mode: string) => {
    if (caps?.riskyModes.includes(mode)) {
      setAsk({ body: tLoops("loops.risky_mode_q", { "mode": mode }), title: t("common.confirm_title"), run: () => void send({ kind: "configure", permissionMode: mode }) });
      return;
    }
    void send({ kind: "configure", permissionMode: mode });
  };

  const p = view.progress;
  const pct = p && p.total > 0 ? Math.round((p.done / p.total) * 100) : 0;
  // BUG-0348/0349: die Pause gilt, sobald die Session geparkt ist; „Fortsetzen“ des Loops hebt sie sofort auf.
  const paused = loopPaused(view, sessionStatus);
  const running = view.live?.state === "working" && view.live.running;
  const now = useNow(view.live && loopLiveText(view, paused, Date.now())?.elapsed ? 1000 : 0);
  // Steht die aktuelle Aufgabe schon in der Tätigkeitszeile, wiederholt der Fortschritt sie nicht.
  const stepShown = running && p?.step !== null && p?.step !== undefined;
  const steps = caps?.gates.length ? [...caps.gates, ...view.gates.map((gate) => gate.name).filter((name) => !caps.gates.includes(name))] : view.gates.map((gate) => gate.name);
  return (
    <section class="loop-panel" aria-label={t("loops.loop")}>
      <div class="loop-head">
        <LoopBadge adapter={adapter} view={view} parked={paused} />
        {view.line && <span class="dim">{tLoops("loops.lane")} {view.line}</span>}
        {view.activity && view.live?.state !== "starting" && <span class="dim">{view.activity}</span>}
      </div>
      {view.broken.length > 0 && (
        <div class="loop-alert bad" role="alert">
          {tLoops("loops.loop_disturbed")} {view.broken.join(" · ")}
        </div>
      )}
      {view.hold && (
        <div class="loop-alert warn" role="status">
          {tLoops("loops.waits_for_person")} {view.hold}
        </div>
      )}
      <LoopLive view={view} paused={paused} now={now} />
      {factory && (
        <FactoryBlock
          sessionId={sessionId}
          view={view}
          factory={factory}
          hostId={hostId}
          api={api}
          client={client}
          onError={onError}
          onAsk={(question, run) => setAsk({ body: question, title: t("common.confirm_title"), run })}
        />
      )}
      {p && p.total > 0 && (
        <div class="loop-progress">
          <div class="loop-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={tLoops("loops.loop_progress")}>
            <div style={`width: ${pct}%`} />
          </div>
          <span>
            {p.done} {t("common.word_of")} {p.total} {tLoops("loops.tasks")}
            {p.phase ? ` · ${p.phase}` : ""}
            {p.step && !stepShown ? ` · ${p.step}` : ""}
            {p.source === "hermes" ? " (Hermes)" : ""}
          </span>
        </div>
      )}
      {!factory && (view.tasks.length > 0 || p === null || p.total === 0) && <LoopTasks tasks={view.tasks} />}
      <LoopSteps names={steps} view={view} />
      {view.gate && (
        <div class="loop-gate-line" data-testid="loop-gate">
          {tLoops("loops.gate")} <strong>{view.gate.name}</strong>: <span class={`gate-${view.gate.state === "pass" ? "passed" : view.gate.state === "fail" ? "failed" : view.gate.state}`}>{GATE_STATE[view.gate.state] ?? view.gate.state}</span>
        </div>
      )}
      {view.orchestrator && Object.keys(view.orchestrator.userGates).length > 0 && (
        <div data-testid="loop-gate">
          {tLoops("loops.orchestrator_approvals")}{" "}
          {Object.entries(view.orchestrator.userGates).map(([k, ok]) => `${k} ${ok ? "ja" : "nein"}`).join(" · ")}
          {view.orchestrator.note && <div class="dim">{view.orchestrator.note}</div>}
        </div>
      )}
      {view.stats && (
        <div class="dim">
          {view.stats.completed} {tLoops("loops.features_done")} {view.stats.inProgress} {tLoops("loops.in_progress")}
        </div>
      )}
      {view.notices.some((n) => n.level !== "1") && (
        <ul class="loop-notices">
          {view.notices
            .filter((n) => n.level !== "1")
            .map((n, i) => (
              <li key={i}>
                {tLoops("loops.escalation")} {n.level}: {n.reason}
                {n.fundstelle ? ` (${n.fundstelle})` : ""}
              </li>
            ))}
        </ul>
      )}
      {view.report && (
        <details class="loop-report">
          <summary>
            {tLoops("loops.daily_report")}
            {Object.keys(view.report.counts).length > 0 ? ` (${Object.entries(view.report.counts).map(([k, n]) => `${k} ${n}`).join(", ")})` : ""}
          </summary>
          {view.report.text ? <pre>{view.report.text}</pre> : <p class="dim">{tLoops("loops.full_text_blob")}</p>}
        </details>
      )}
      {caps && caps.controls.length > 0 && (
        <div class="loop-controls">
          {caps.controls.includes("pause") && caps.controls.includes("resume") && (
            <Button disabled={disabled} onClick={() => void send({ kind: paused ? "resume" : "park" })}>
              {tLoops(paused ? "loops.continue" : "loops.pause")}
            </Button>
          )}
          {caps.controls.includes("setMode") && caps.modes.length > 0 && (
            <label>
              {t("loops.mode")}
              <select aria-label={tLoops("loops.loop_mode")} disabled={disabled} value={view.mode ?? ""} onChange={(e) => changeMode((e.target as HTMLSelectElement).value)}>
                {view.mode === null && <option value="">{t("status.unknown")}</option>}
                {caps.modes.map((m) => (
                  <option key={m} value={m}>
                    {m}
                    {caps.riskyModes.includes(m) ? " (Außenwirkung)" : ""}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      )}
      <ConfirmDialog
        open={ask !== null}
        onClose={() => setAsk(null)}
        onConfirm={() => {
          const run = ask?.run;
          setAsk(null);
          run?.();
        }}
        title={ask?.title ?? ""}
        body={ask?.body ?? ""}
      />
    </section>
  );
}
