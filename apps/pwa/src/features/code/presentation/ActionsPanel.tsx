import { t } from "../../../shared/i18n/index.ts";
import { useMemo } from "preact/hooks";
import type { ActionDefinition } from "../application/ports.ts";
import { useCodeActions } from "../application/use-code-actions.ts";
import { loopbackFromOutput } from "../domain/loopback.ts";
import { KIND_TEXT, STATUS_TEXT } from "../domain/labels.ts";
import { Button } from "../../../shared/ui/index.ts";
import { tCode } from "../i18n.ts";

/** Befehle des Repos nach Quelle gruppiert, je mit „Ausführen“. */
export function ActionsPanel({ sessionId, hostId, active = true }: { sessionId: string; hostId: string | null; active?: boolean }) {
  const { actions, runs, params, setParams, error, open, setOpen, filter, setFilter, local, shell, runningRun, run, stop } = useCodeActions(sessionId, hostId, active);
  const groups = useMemo(() => {
    const needle = filter.trim().toLowerCase();
    const by = new Map<string, ActionDefinition[]>();
    for (const a of actions ?? []) {
      if (needle && !`${a.label} ${a.argv.join(" ")}`.toLowerCase().includes(needle)) continue;
      const key = a.source ?? KIND_TEXT[a.kind];
      by.set(key, [...(by.get(key) ?? []), a]);
    }
    return [...by.entries()];
  }, [actions, filter]);

  if (!actions) return error ? <div class="reply-error">{error}</div> : null;
  return (
    <div class="code-actions">
      <h3>{t("session.commands")}</h3>
      <input
        type="search"
        class="action-filter"
        placeholder={tCode("code.filter_commands_a")}
        aria-label={tCode("code.filter_commands")}
        value={filter}
        onInput={(e) => setFilter((e.target as HTMLInputElement).value)}
      />
      {error && <div class="reply-error">{error}</div>}
      {groups.length === 0 && <div class="ui-empty">{tCode("code.no_matching_commands")}</div>}
      {groups.map(([source, list]) => (
        <section key={source} class="action-group" aria-label={source}>
          <h4 class="action-source dim">{source}</h4>
          {list.map((a) => {
            const last = runs.find((r) => r.actionId === a.id);
            const live = runningRun(a.id);
            const browserUrl = local && live ? loopbackFromOutput(live.output) : null;
            return (
              <div key={a.id} class="action-row">
                <div class="action-main">
                  <span class={`action-kind ${a.kind}`}>{KIND_TEXT[a.kind]}</span>
                  <span class="action-label" title={a.argv.join(" ")}>
                    {a.label}
                  </span>
                  {last && (
                    <Button
                      onClick={() => setOpen(open === a.id ? null : a.id)}
                      aria-expanded={open === a.id}
                      class={`action-status-btn ${last.status}`}
                    >
                      {STATUS_TEXT[last.status]}
                      {last.exitCode !== null && last.status !== "succeeded" ? ` · Code ${last.exitCode}` : ""}
                    </Button>
                  )}
                  {live ? (
                    <Button aria-label={`${a.label} stoppen`} onClick={() => void stop(live)} variant="danger">
                      {tCode("code.stop")}
                    </Button>
                  ) : (
                    <Button
                      disabled={runs.filter((r) => r.status === "running").length >= 4}
                      aria-label={`${a.label} ausführen`}
                      title={
                        a.longRunning
                          ? "Startet ohne Zeitlimit bis „Stoppen“; Fenster öffnen sich auf dem Rechner des Hubs"
                          : undefined
                      }
                      onClick={() => void run(a)}
                    >
                      {t("code.run")}
                    </Button>
                  )}
                  {browserUrl && (
                    <Button aria-label={`${a.label}: ${tCode("code.open_in_browser")}`} onClick={() => shell.openBrowser(sessionId, browserUrl)}>
                      {tCode("code.open_in_browser")}
                    </Button>
                  )}
                </div>
                {Object.entries(a.params).map(([name, p]) => (
                  <input
                    key={name}
                    placeholder={`${name}${p.optional ? " (optional)" : ""}${p.description ? ` — ${p.description}` : ""}`}
                    aria-label={`${a.label}: ${name}`}
                    value={params[a.id]?.[name] ?? ""}
                    onInput={(e) =>
                      setParams((prev) => ({
                        ...prev,
                        [a.id]: { ...prev[a.id], [name]: (e.target as HTMLInputElement).value },
                      }))
                    }
                  />
                ))}
                {last && open === a.id && (
                  <pre class="action-output">
                    {last.outputTruncated ? "…" : ""}
                    {last.output || (last.status === "running" ? "…" : "(keine Ausgabe)")}
                  </pre>
                )}
              </div>
            );
          })}
        </section>
      ))}
    </div>
  );
}
