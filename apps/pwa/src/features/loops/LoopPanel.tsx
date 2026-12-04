import { t } from "../../shared/i18n/index.ts";
import { useEffect, useState } from "preact/hooks";
import type { LoopInfo } from "@ancientvoid/contracts";
import type { hubApi } from "../../shared/api.ts";
import { formatTimestamp } from "../../shared/media.ts";
import { loopBadge, loopLiveText, loopPaused, type LoopLiveMark, type LoopView } from "./loop-view.ts";
import { Button, ConfirmDialog } from "../../shared/ui/index.ts";
const GATE_STATE: Record<string, string> = { running: "läuft", passed: "bestanden", pass: "bestanden", failed: "fehlgeschlagen", fail: "fehlgeschlagen", green: "grün", red: "rot" };

/** Zustandssprache (EPIC-P43 §4.1): das Zeichen je Loop-Zustand — Atmen bei Arbeit, Ruf bei „du bist dran“. */
const MARK_MOTION: Record<LoopLiveMark, string> = { working: "mv-breathe", approval: "mv-call", error: "mv-shake", done: "mv-snap", quiet: "" };

/** Die Schritte eines Dark-Laufs in Worten; Gates anderer Loops stehen da unter ihrem Namen. */
const STEP_LABEL: Record<string, string> = { verify: "loops.step_verify", review: "loops.step_review", ci: "loops.step_ci", merge: "loops.step_merge", policy: "loops.step_policy" };

/** Gate-Meldungen verschiedener Loops auf die vier Schritt-Stände: erledigt, aktuell, rot, offen. */
function stepState(state: string): "green" | "running" | "red" | "pending" {
  if (/^(green|passed|pass|success|ok)$/i.test(state)) return "green";
  if (/^(red|failed|fail|error)$/i.test(state)) return "red";
  if (/^(running|in_progress)$/i.test(state)) return "running";
  return "pending";
}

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

/** Kopf-Abzeichen der Session: Loop, Name, Betriebsart — Störung und Halt fallen sofort auf. */
export function LoopBadge({ adapter, view, parked = false }: { adapter: string; view: LoopView; parked?: boolean }) {
  const badge = loopBadge(adapter, parked ? { ...view, paused: true } : view);
  return <span class={`loop-badge ${badge.tone}`}>{badge.text}</span>;
}

/**
 * BUG-0347: was der Loop gerade tut — Zeichen, Überschrift, Grund, verstrichene Zeit. Die Zeile steht
 * immer da, solange der Loop lebt: ein stiller Agent ist sonst von „es läuft nichts“ nicht zu unterscheiden.
 */
function LoopLive({ view, paused, now }: { view: LoopView; paused: boolean; now: number }) {
  const live = view.live;
  const text = loopLiveText(view, paused, now);
  if (!live || !text) return null;
  const motion = MARK_MOTION[text.mark];
  const markClass = motion ? `status-mark ${motion}` : "status-mark";
  const since = Date.parse(live.since);
  const beat = Date.parse(live.beat);
  const showPr = live.prUrl !== null && ["ci", "merge", "waiting", "blocked", "done"].includes(live.state);
  return (
    <div class="loop-live" data-testid="loop-live" data-state={paused && view.hold === null ? "paused" : live.state}>
      <span class={`status status-${text.mark}`} aria-hidden="true">
        <span key={text.mark} class={markClass} />
      </span>
      <div class="loop-live-body">
        <div class="loop-live-title">
          <span class="loop-live-text" role="status">
            {t(text.title.key, text.title.params)}
          </span>
          {text.elapsed && Number.isFinite(since) && (
            <time class="loop-live-elapsed" dateTime={live.since}>
              {formatTimestamp(now - since)}
            </time>
          )}
        </div>
        {text.detail && <div class="loop-live-detail">{t(text.detail.key, text.detail.params)}</div>}
        {text.stale && Number.isFinite(beat) && (
          <div class="loop-live-stale" role="status">
            {t("loops.live_stale", { dur: formatTimestamp(now - beat) })}
          </div>
        )}
        {showPr && (
          <a class="loop-live-pr" href={live.prUrl!} target="_blank" rel="noopener noreferrer">
            {t("loops.live_pr")}
          </a>
        )}
      </div>
    </div>
  );
}

/** BUG-0347: die Schritte des Laufs als Leiste — erledigt, aktuell, rot, offen — auf einen Blick statt einer Zeile. */
function LoopSteps({ names, view }: { names: readonly string[]; view: LoopView }) {
  if (view.gates.length === 0 || names.length === 0) return null;
  return (
    <ol class="loop-steps" aria-label={t("loops.steps")}>
      {names.map((name) => {
        const raw = view.gates.find((gate) => gate.name === name)?.state ?? "pending";
        const state = stepState(raw);
        const label = STEP_LABEL[name] ? t(STEP_LABEL[name]) : name;
        return (
          <li key={name} class="loop-step" data-state={state} data-gate={name} aria-current={state === "running" ? "step" : undefined}>
            <span class="loop-step-mark" aria-hidden="true">
              {state === "green" ? "✓" : ""}
            </span>
            <span class="loop-step-label">{label}</span>
            {GATE_STATE[raw] && <span class="sr-only">{`: ${GATE_STATE[raw]}`}</span>}
          </li>
        );
      })}
    </ol>
  );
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
  api: Pick<typeof hubApi, "loops" | "steer" | "session" | "factoryCommand">;
  onError: (message: string) => void;
  /** EPIC-P26: Verknüpfung dieser Session mit dem Factory-Treiber, aus `factory.linkage` gelesen. */
  factory?: { role: string; partner: string } | null;
  hostId?: string | null;
}) {
  const loopId = adapter.replace(/^loop:/, "");
  const [info, setInfo] = useState<LoopInfo | null>(null);
  useEffect(() => {
    let live = true;
    api
      .loops()
      .then((all) => live && setInfo(all.find((l) => l.id === loopId) ?? null))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [api, loopId]);

  const caps = info?.capabilities ?? null;
  // Treiber-Status wird gelesen, nicht geraten: endet nur der Treiber, darf der Beobachter nicht „läuft“ zeigen.
  const driverId = factory?.role === "observer" ? factory.partner : null;
  const [driverStatus, setDriverStatus] = useState<string | null>(null);
  useEffect(() => {
    if (!driverId) return;
    let live = true;
    const read = () => api.session(driverId).then((r) => live && setDriverStatus(r.status)).catch(() => live && setDriverStatus(null));
    void read();
    const timer = setInterval(() => void read(), 5000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [api, driverId]);
  const driverEnded = driverStatus !== null && ["stopped", "error", "interrupted"].includes(driverStatus);
  const [modus, setModus] = useState<"a" | "b">("b");
  const [provider, setProvider] = useState<"anthropic" | "zai">("anthropic");
  const [busy, setBusy] = useState(false);
  // Bestätigungs-Modal statt Browser-confirm(): die ausstehende Aktion wartet
  // auf die Antwort (question für Factory-Befehle, Betriebsart für risky Modes).
  const [ask, setAsk] = useState<{ body: string; title: string; run: () => void } | null>(null);
  const command = async (body: Parameters<typeof api.factoryCommand>[1], question?: string) => {
    if (question) {
      setAsk({ body: question, title: t("common.confirm_title"), run: () => void doCommand(body) });
      return;
    }
    await doCommand(body);
  };
  const doCommand = async (body: Parameters<typeof api.factoryCommand>[1]) => {
    setBusy(true);
    const ack = await api.factoryCommand(sessionId, body);
    setBusy(false);
    if (!ack.ok) onError(ack.detail ?? "Der Befehl wurde abgelehnt.");
  };
  const send = async (input: Parameters<typeof api.steer>[1]) => {
    try {
      const ack = await api.steer(sessionId, input);
      if (!ack.ok) onError(ack.detail ?? "Der Loop hat den Befehl abgelehnt.");
    } catch (err) {
      onError(err instanceof Error ? err.message : "Befehl fehlgeschlagen.");
    }
  };
  const changeMode = (mode: string) => {
    if (caps?.riskyModes.includes(mode)) {
      setAsk({ body: t("loops.risky_mode_q", { "mode": mode }), title: t("common.confirm_title"), run: () => void send({ kind: "configure", permissionMode: mode }) });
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
  const current = view.tasks.find((task) => task.status === "current") ?? null;
  const steps = caps?.gates.length ? [...caps.gates, ...view.gates.map((gate) => gate.name).filter((name) => !caps.gates.includes(name))] : view.gates.map((gate) => gate.name);
  const taskList = (
    <ul>
      {view.tasks.map((task) => (
        <li key={task.id} data-status={task.status} class={task.status === "current" ? "loop-task-current" : task.status === "done" ? "dim" : undefined}>
          <span aria-hidden="true">{task.status === "done" ? "✓" : task.status === "current" ? "→" : "○"}</span>{" "}
          <strong>{task.id}</strong>
          {task.text && task.text !== task.id ? ` — ${task.text}` : ""}
        </li>
      ))}
    </ul>
  );
  return (
    <section class="loop-panel" aria-label={t("loops.loop")}>
      <div class="loop-head">
        <LoopBadge adapter={adapter} view={view} parked={paused} />
        {view.line && <span class="dim">{t("loops.lane")} {view.line}</span>}
        {view.activity && view.live?.state !== "starting" && <span class="dim">{view.activity}</span>}
      </div>
      {view.broken.length > 0 && (
        <div class="loop-alert bad" role="alert">
          {t("loops.loop_disturbed")} {view.broken.join(" · ")}
        </div>
      )}
      {view.hold && (
        <div class="loop-alert warn" role="status">
          {t("loops.waits_for_person")} {view.hold}
        </div>
      )}
      <LoopLive view={view} paused={paused} now={now} />
      {factory && (
        <div class="loop-factory" aria-label={t("loops.factory_project")}>
          <div>
            {t("loops.link")}{" "}
            {driverId ? (
              <>
                {t("loops.driver")}{" "}
                <a href={`#/${hostId ? `hosts/${encodeURIComponent(hostId)}/` : ""}sessions/${encodeURIComponent(driverId)}`}>{t("loops.open")}</a>
                {" · "}
                <span class={driverEnded ? "gate-failed" : "gate-passed"}>{driverStatus === null ? "Status unbekannt" : driverEnded ? "Treiber beendet" : "Treiber läuft"}</span>
              </>
            ) : (
              "Treiber-Session"
            )}
          </div>
          {driverEnded && (
            <div class="loop-alert warn" role="status">
              {t("loops.driver_ended")}
            </div>
          )}
          <div>
            {t("loops.intake")}{" "}
            {view.intake ? (
              <>
                {view.intake.status ?? t("status.unknown")} · {view.intake.ready ? "ausführungsbereit" : "noch nicht ausführungsbereit"}
                {view.intake.next ? ` · nächste Aktion: ${view.intake.next}` : ""}
              </>
            ) : (
              "noch nicht gemeldet"
            )}
          </div>
          {view.lauf && (
            <div>
              {t("loops.run_colon")} {view.lauf.task ?? "?"} {t("loops.phase_frag")} {view.lauf.phase ?? "?"}
            </div>
          )}
          <div class="loop-controls">
            <Button disabled={busy} onClick={() => void command({ command: "resume" })}>
              {t("loops.resume")}
            </Button>
            <Button disabled={busy} onClick={() => void command({ command: "end_run" }, "Lauf beenden? Treiber und Beobachter werden gestoppt.")}>
              {t("loops.end_run")}
            </Button>
            <label>
              {t("loops.mode")}
              <select aria-label={t("loops.factory_mode")} value={modus} onChange={(e) => setModus((e.target as HTMLSelectElement).value as "a" | "b")}>
                <option value="b">b</option>
                <option value="a">{t("loops.a_auto_merge")}</option>
              </select>
            </label>
            <label>
              {t("loops.provider")}
              <select aria-label={t("loops.factory_provider")} value={provider} onChange={(e) => setProvider((e.target as HTMLSelectElement).value as "anthropic" | "zai")}>
                <option value="anthropic">{t("loops.anthropic")}</option>
                <option value="zai">{t("loops.zai")}</option>
              </select>
            </label>
            <Button
              disabled={busy}
              onClick={() =>
                void command(
                  { command: "set_mode", modus, provider, ...(modus === "a" ? { confirm: true } : {}) },
                  modus === "a" ? "Betriebsart „a“ merged automatisch, ohne dass ein Mensch freigibt. Wirklich wechseln?" : undefined,
                )
              }
            >
              {t("loops.set_mode")}
            </Button>
          </div>
        </div>
      )}
      {p && p.total > 0 && (
        <div class="loop-progress">
          <div class="loop-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={t("loops.loop_progress")}>
            <div style={`width: ${pct}%`} />
          </div>
          <span>
            {p.done} {t("common.word_of")} {p.total} {t("loops.tasks")}
            {p.phase ? ` · ${p.phase}` : ""}
            {p.step && !stepShown ? ` · ${p.step}` : ""}
            {p.source === "hermes" ? " (Hermes)" : ""}
          </span>
        </div>
      )}
      {!factory && (view.tasks.length > 0 || p === null || p.total === 0) &&
        (view.tasks.length === 0 ? (
          <p class="loop-tasks loop-tasks-none" data-testid="loop-tasks">
            <strong>{t("loops.tasks")}</strong> — {t("loops.tasks_none")}
          </p>
        ) : (
          <details class="loop-tasks loop-tasks-list" data-testid="loop-tasks" open={view.tasks.length <= 12}>
            <summary>{view.tasks.length <= 12 ? t("loops.tasks") : t("loops.tasks_all", { n: view.tasks.length })}</summary>
            {view.tasks.length > 12 && current && (
              <div class="loop-task-now">
                <span aria-hidden="true">→</span> <strong>{current.id}</strong>
                {current.text !== current.id ? ` — ${current.text}` : ""}
              </div>
            )}
            {taskList}
          </details>
        ))}
      <LoopSteps names={steps} view={view} />
      {view.gate && (
        <div class="loop-gate-line" data-testid="loop-gate">
          {t("loops.gate")} <strong>{view.gate.name}</strong>: <span class={`gate-${view.gate.state === "pass" ? "passed" : view.gate.state === "fail" ? "failed" : view.gate.state}`}>{GATE_STATE[view.gate.state] ?? view.gate.state}</span>
        </div>
      )}
      {view.orchestrator && Object.keys(view.orchestrator.userGates).length > 0 && (
        <div data-testid="loop-gate">
          {t("loops.orchestrator_approvals")}{" "}
          {Object.entries(view.orchestrator.userGates).map(([k, ok]) => `${k} ${ok ? "ja" : "nein"}`).join(" · ")}
          {view.orchestrator.note && <div class="dim">{view.orchestrator.note}</div>}
        </div>
      )}
      {view.stats && (
        <div class="dim">
          {view.stats.completed} {t("loops.features_done")} {view.stats.inProgress} {t("loops.in_progress")}
        </div>
      )}
      {view.notices.some((n) => n.level !== "1") && (
        <ul class="loop-notices">
          {view.notices
            .filter((n) => n.level !== "1")
            .map((n, i) => (
              <li key={i}>
                {t("loops.escalation")} {n.level}: {n.reason}
                {n.fundstelle ? ` (${n.fundstelle})` : ""}
              </li>
            ))}
        </ul>
      )}
      {view.report && (
        <details class="loop-report">
          <summary>
            {t("loops.daily_report")}
            {Object.keys(view.report.counts).length > 0 ? ` (${Object.entries(view.report.counts).map(([k, n]) => `${k} ${n}`).join(", ")})` : ""}
          </summary>
          {view.report.text ? <pre>{view.report.text}</pre> : <p class="dim">{t("loops.full_text_blob")}</p>}
        </details>
      )}
      {caps && caps.controls.length > 0 && (
        <div class="loop-controls">
          {caps.controls.includes("pause") && caps.controls.includes("resume") && (
            <Button disabled={disabled} onClick={() => void send({ kind: paused ? "resume" : "park" })}>
              {t(paused ? "loops.continue" : "loops.pause")}
            </Button>
          )}
          {caps.controls.includes("setMode") && caps.modes.length > 0 && (
            <label>
              {t("loops.mode")}
              <select aria-label={t("loops.loop_mode")} disabled={disabled} value={view.mode ?? ""} onChange={(e) => changeMode((e.target as HTMLSelectElement).value)}>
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
