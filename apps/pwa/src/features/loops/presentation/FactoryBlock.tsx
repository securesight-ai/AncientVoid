import { t } from "../../../shared/i18n/index.ts";
import { useEffect, useState } from "preact/hooks";
import { Button } from "../../../shared/ui/index.ts";
import type { FactoryCommandBody, LoopSessionApi, LoopsClient } from "../application/ports.ts";
import type { LoopView } from "../domain/loop-view.ts";
import { tLoops } from "../i18n.ts";

/** EPIC-P26: Factory-Verknüpfung einer Session — Treiber-Status, Intake, Lauf und die Befehle. */
export function FactoryBlock({
  sessionId,
  view,
  factory,
  hostId,
  api,
  client,
  onError,
  onAsk,
}: {
  sessionId: string;
  view: LoopView;
  factory: { role: string; partner: string };
  hostId?: string | null;
  api: Pick<LoopSessionApi, "session">;
  client: Pick<LoopsClient, "factoryCommand">;
  onError: (message: string) => void;
  onAsk: (question: string, run: () => void) => void;
}) {
  // Treiber-Status wird gelesen, nicht geraten: endet nur der Treiber, darf der Beobachter nicht „läuft“ zeigen.
  const driverId = factory.role === "observer" ? factory.partner : null;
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
  const command = async (body: FactoryCommandBody, question?: string) => {
    if (question) {
      onAsk(question, () => void doCommand(body));
      return;
    }
    await doCommand(body);
  };
  const doCommand = async (body: FactoryCommandBody) => {
    setBusy(true);
    const ack = await client.factoryCommand(sessionId, body);
    setBusy(false);
    if (!ack.ok) onError(ack.detail ?? "Der Befehl wurde abgelehnt.");
  };
  return (
        <div class="loop-factory" aria-label={tLoops("loops.factory_project")}>
          <div>
            {tLoops("loops.link")}{" "}
            {driverId ? (
              <>
                {tLoops("loops.driver")}{" "}
                <a href={`#/${hostId ? `hosts/${encodeURIComponent(hostId)}/` : ""}sessions/${encodeURIComponent(driverId)}`}>{tLoops("loops.open")}</a>
                {" · "}
                <span class={driverEnded ? "gate-failed" : "gate-passed"}>{driverStatus === null ? "Status unbekannt" : driverEnded ? "Treiber beendet" : "Treiber läuft"}</span>
              </>
            ) : (
              "Treiber-Session"
            )}
          </div>
          {driverEnded && (
            <div class="loop-alert warn" role="status">
              {tLoops("loops.driver_ended")}
            </div>
          )}
          <div>
            {tLoops("loops.intake")}{" "}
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
              {tLoops("loops.run_colon")} {view.lauf.task ?? "?"} {tLoops("loops.phase_frag")} {view.lauf.phase ?? "?"}
            </div>
          )}
          <div class="loop-controls">
            <Button disabled={busy} onClick={() => void command({ command: "resume" })}>
              {tLoops("loops.resume")}
            </Button>
            <Button disabled={busy} onClick={() => void command({ command: "end_run" }, "Lauf beenden? Treiber und Beobachter werden gestoppt.")}>
              {tLoops("loops.end_run")}
            </Button>
            <label>
              {t("loops.mode")}
              <select aria-label={tLoops("loops.factory_mode")} value={modus} onChange={(e) => setModus((e.target as HTMLSelectElement).value as "a" | "b")}>
                <option value="b">b</option>
                <option value="a">{tLoops("loops.a_auto_merge")}</option>
              </select>
            </label>
            <label>
              {tLoops("loops.provider")}
              <select aria-label={tLoops("loops.factory_provider")} value={provider} onChange={(e) => setProvider((e.target as HTMLSelectElement).value as "anthropic" | "zai")}>
                <option value="anthropic">{tLoops("loops.anthropic")}</option>
                <option value="zai">{tLoops("loops.zai")}</option>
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
              {tLoops("loops.set_mode")}
            </Button>
          </div>
        </div>
  );
}
