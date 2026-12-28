import { t } from "../../../shared/i18n/index.ts";
import { useCommandsFrame } from "../application/frame-context.ts";
import { useCommandRun } from "../application/use-command-run.ts";
import { useCommandSources } from "../application/use-command-sources.ts";
import { runClientStep } from "./run-client-step.ts";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { COMMANDS as EXAMPLES, quickMatches, type QuickTarget } from "../application/quick.ts";
import { useOverlayFocus } from "./use-overlay-focus.ts";
import { CommandForm } from "./CommandForm.tsx";
import { CommandOutcome } from "./CommandOutcome.tsx";
import { QuickJumps } from "./QuickJumps.tsx";
import { deviceSession } from "../../../shared/session/device.ts";
import { tCommands } from "../i18n.ts";
const commandBarListeners = new Set<() => void>();

/** Open the command bar from anywhere. */
export function openCommandBar(): void {
  for (const fn of commandBarListeners) fn();
}
/**
 * T9.4 (ADR-0027): one text entry for the whole hub — Ctrl/Cmd+K or ✦.
 * Reading and navigating run at once; anything that changes something
 * shows its target and waits for "Ausführen". Approvals, passkeys and
 * secrets stay taps (the hub says so).
 */
export function CommandBar({
  embedded = false,
  active = true,
  onClose,
}: { embedded?: boolean; active?: boolean; onClose?: () => void } = {}) {
  const { shell } = useCommandsFrame();
  const [open, setOpen] = useState(embedded);
  const [text, setText] = useState("");
  const { plan, answers, setAnswers, busy, message, results, edit, setEdit, execute, submit, reset } = useCommandRun(embedded, (step) => runClientStep(shell, step), () => setOpen(false));
  const input = useRef<HTMLInputElement>(null);
  const [, setSourceTick] = useState(0);
  const [selected, setSelected] = useState(-1);
  const sources = useCommandSources(open, active);
  const here = shell.getHere();
  const jumps =
    plan || results || edit
      ? []
      : quickMatches(text, {
          ...sources,
          desks: shell.canOpenDesk(),
          sourceRefs: shell.sourcesOf(here.sessionId ?? "new"),
          notes: sources.sessions.flatMap((s) => {
            const note = shell.readStatusNote(s.id);
            return note ? [{ sessionId: s.id, hostId: s.hostId ?? null, text: note }] : [];
          }),
          here: here.sessionId ? { sessionId: here.sessionId, hostId: here.hostId } : null,
        });

  useLayoutEffect(() => setSelected(-1), [text]);
  useEffect(() => {
    const sync = () => setSourceTick((n) => n + 1);
    const offs = [shell.subscribeSources(sync), shell.subscribeStatusNotes(sync)];
    window.addEventListener("storage", sync);
    return () => {
      for (const off of offs) off();
      window.removeEventListener("storage", sync);
    };
  }, [shell]);

  const jump = (target: QuickTarget) => {
    if (target.kind === "befehl") {
      setText(target.text);
      input.current?.focus();
      return;
    }
    if (!embedded) {
      setOpen(false);
      setText("");
    }
    if (target.kind === "ebene") shell.openLayer(target.layer);
    else if (target.kind === "quelle") shell.jumpToSource(target);
    else if (target.kind === "statusnotiz") {
      deviceSession.set("ancientvoid.open-status-note", target.sessionId);
      runClientStep(shell, { op: "session.open", sessionId: target.sessionId, hostId: target.hostId });
      shell.requestOpenStatusNote();
    } else if (target.kind === "session")
      runClientStep(shell, { op: "session.open", sessionId: target.sessionId, hostId: target.hostId });
    else if (target.kind === "datei")
      runClientStep(shell, {
        op: "code.search",
        sessionId: target.sessionId,
        hostId: target.hostId,
        text: target.text,
      });
    else if (target.kind === "werkzeug") location.hash = target.hash ?? shell.pageHash(target.page);
    else {
      shell.preselectProject(target.path);
      location.hash = shell.pageHash("new");
    }
  };

  const { ref: sheet } = useOverlayFocus<HTMLDivElement>(open && !embedded, {
    preferred: () => input.current,
  });
  useEffect(() => {
    if (embedded) {
      if (!active) return;
      return shell.registerShortcut("command.close", (e) => {
        e.preventDefault();
        onClose?.();
      });
    }
    const openGrid = () => shell.openContent({ sessionId: "", content: { kind: "search" } });
    const openIt = () => {
      if (!openGrid()) setOpen(true);
    };
    commandBarListeners.add(openIt);
    const offToggle = shell.registerShortcut("command.toggle", (e) => {
      e.preventDefault();
      if (!openGrid()) setOpen((o) => !o);
    });
    const offClose = open
      ? shell.registerShortcut("command.close", (e) => {
          e.preventDefault();
          setOpen(false);
        })
      : null;
    return () => {
      commandBarListeners.delete(openIt);
      offToggle();
      offClose?.();
    };
  }, [open, embedded, active, onClose, shell]);

  useEffect(() => {
    if (open && active) setTimeout(() => input.current?.focus(), 0);
    else if (!open) reset();
  }, [open, active]);

  if (!open) return null;

  return (
    <>
      {!embedded && (
        <div
          class="command-backdrop window-backdrop"
          aria-hidden="true"
          onClick={() => {
            setOpen(false);
            setText("");
          }}
        />
      )}
      <div
        class={`command-sheet${embedded ? " command-card" : ""}`}
        role={embedded ? "region" : "dialog"}
        aria-label={embedded ? t("knowledge.search") : tCommands("commands.voice_order")}
        ref={sheet}
      >
        <CommandForm
          inputRef={input}
          text={text}
          busy={busy}
          jumps={jumps}
          selected={selected}
          onText={setText}
          onSelected={setSelected}
          onSubmitChosen={() => jump(jumps[selected]!.target)}
          onSubmitText={() => {
            setAnswers({});
            void submit(text, {});
          }}
          onClose={() => (embedded ? onClose?.() : setOpen(false))}
        />
        <QuickJumps jumps={jumps} selected={selected} onJump={jump} />
        <CommandOutcome
          plan={plan}
          message={message}
          results={results}
          edit={edit}
          answers={answers}
          busy={busy}
          text={text}
          onAnswers={setAnswers}
          onSubmit={(next) => void submit(text, next)}
          onExecute={(p) => void execute(p)}
          onEdit={setEdit}
          onExample={setText}
          examples={EXAMPLES}
        />
      </div>
    </>
  );
}
