import { Button, Markdown, type FileLinkContext } from "../../../shared/ui/index.ts";
import { stampLabel } from "../../../shared/i18n/day-label.ts";
import type { NormalizedEvent } from "../../../shared/session/ws.ts";
import { useShellStop } from "../application/use-shell-stop.ts";
import { useSessionFrame } from "../application/frame-context.ts";
import { tSession } from "../i18n.ts";
import { CopyButton } from "./CopyButton.tsx";

type ShellStatus = "running" | "succeeded" | "failed" | "timeout" | "stopped";

/** Der Zustand aus dem Ergebnis; ohne Ergebnis läuft der Befehl noch. */
function statusOf(result: NormalizedEvent | undefined): ShellStatus {
  const status = result?.payload.status;
  return status === "succeeded" || status === "failed" || status === "timeout" || status === "stopped" ? status : "running";
}

const statusText = (status: ShellStatus): string => tSession(`session.shell_${status}`);

/** Der Befehl steht im Ereignis (`input.command`); ältere Stände tragen ihn nur in der Zusammenfassung. */
function commandOf(event: NormalizedEvent): string {
  const input = event.payload.input;
  if (typeof input === "object" && input !== null && "command" in input && typeof input.command === "string") return input.command;
  return event.summary.replace(/^! /, "");
}

/**
 * EPIC-P126 (ADR-0168): der Befehl, den ein Mensch getippt hat — wörtlich, mit seinem Zustand und
 * „Stoppen“, solange er läuft. Keine Werkzeugzeile: Das ist die Arbeit der Person, nicht des Agenten.
 */
function ShellCommandCard({ event, result, sessionId }: { event: NormalizedEvent; result: NormalizedEvent | undefined; sessionId: string | undefined }) {
  const { fehler, stop } = useShellStop();
  const status = statusOf(result);
  const runId = event.payload.id;
  const actor = event.payload.actor;
  const stoppbar = status === "running" && sessionId && typeof runId === "string";
  return (
    <div class="event shell-command" data-seq={event.seq} data-testid="shell-command" data-state={status}>
      <div class="meta">
        <span>
          #{event.seq} · {tSession("session.shell_command")}
          {typeof actor === "string" && actor ? ` · ${actor}` : ""} · {statusText(status)}
        </span>
        <span>{stampLabel(event.ts)}</span>
      </div>
      <code class="shell-command-line">! {commandOf(event)}</code>
      {stoppbar && (
        <Button
          size="sm"
          onClick={() => void stop(sessionId, runId)}
        >
          {tSession("session.shell_stop")}
        </Button>
      )}
      {fehler && (
        <div class="reply-error" role="alert">
          {fehler}
        </div>
      )}
    </div>
  );
}

/** Das Ende der Ausgabe — der ganze Lauf steht unter „Befehle“ — mit dem Zustand des Befehls. */
function ShellResultCard({ event }: { event: NormalizedEvent }) {
  const status = statusOf(event);
  const output = typeof event.payload.content === "string" ? event.payload.content : "";
  return (
    <div class="event shell-result" data-seq={event.seq} data-testid="shell-result" data-state={status}>
      <div class="meta">
        <span>
          #{event.seq} · {tSession("session.shell_command")} · {statusText(status)}
        </span>
        <span>{stampLabel(event.ts)}</span>
      </div>
      {output ? <pre class="shell-output">{output}</pre> : <div class="dim">{tSession("session.shell_no_output")}</div>}
      {output && <CopyButton text={output} />}
    </div>
  );
}

/** Die Karte zum Ereignis: der Befehl mit seinem Zustand oder das Ende der Ausgabe. */
export function ShellRow({ event, result, sessionId }: { event: NormalizedEvent; result: NormalizedEvent | undefined; sessionId: string | undefined }) {
  return event.type === "tool_use" ? <ShellCommandCard event={event} result={result} sessionId={sessionId} /> : <ShellResultCard event={event} />;
}

/** Eine Antwort mit „Übernehmen“ an Shell-Code-Blöcken: legt `! …` ins Antwortfeld — gesendet wird erst von der Person. */
export function AnswerText({ text, fileLinks }: { text: string; fileLinks: FileLinkContext | undefined }) {
  const frame = useSessionFrame();
  return (
    <Markdown
      class="summary prose"
      text={text}
      fileLinks={fileLinks}
      takeCommand={{ label: tSession("session.take_command"), take: (command) => frame.shell.setField("reply", `! ${command}`) }}
    />
  );
}
