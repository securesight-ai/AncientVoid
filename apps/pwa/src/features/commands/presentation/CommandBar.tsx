import { t } from "../../../shared/i18n/index.ts";
import { commandsApi, commandsShell, openWorkspaceContent } from "../application/frame.ts";
import { runClientStep } from "./run-client-step.ts";
import type { CommandPlan, CommandsFieldId, StepResult } from "../application/ports.ts";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { COMMANDS as EXAMPLES, quickMatches, type QuickSources, type QuickTarget } from "../application/quick.ts";
import { useOverlayFocus } from "./use-overlay-focus.ts";
import { CommandForm } from "./CommandForm.tsx";
import { CommandOutcome } from "./CommandOutcome.tsx";
import { QuickJumps } from "./QuickJumps.tsx";
import { deviceSession } from "../../../shared/session/device.ts";
import { tCommands } from "../i18n.ts";
const commandBarListeners = new Set<() => void>();
const TRANSFORM_TEXT: Record<string, string> = {
  correct: tCommands("commands.tr_correct"),
  shorten: tCommands("commands.tr_shorten"),
  translate_en: tCommands("commands.tr_en"),
  translate_de: tCommands("commands.tr_de"),
  improve: tCommands("commands.tr_improve"),
};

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
  const api = commandsApi();
  const shell = commandsShell();
  const [open, setOpen] = useState(embedded);
  const [text, setText] = useState("");
  const [plan, setPlan] = useState<CommandPlan | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [results, setResults] = useState<StepResult[] | null>(null);
  const [edit, setEdit] = useState<{
    field: CommandsFieldId;
    before: string;
    after: string;
    label: string;
    applied: boolean;
  } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const [sources, setSources] = useState<Omit<QuickSources, "here">>({ sessions: [], projects: [] });
  const [, setSourceTick] = useState(0);
  const [selected, setSelected] = useState(-1);
  const here = shell.getHere();
  const jumps =
    plan || results || edit
      ? []
      : quickMatches(text, {
          ...sources,
          sourceRefs: shell.sourcesOf(here.sessionId ?? "new"),
          notes: sources.sessions.flatMap((s) => {
            const note = shell.readStatusNote(s.id);
            return note ? [{ sessionId: s.id, hostId: s.hostId ?? null, text: note }] : [];
          }),
          here: here.sessionId ? { sessionId: here.sessionId, hostId: here.hostId } : null,
        });

  useEffect(() => {
    if (!open || !active) return;
    let alive = true;
    void api
      .fleetSessions()
      .catch(() => api.sessions())
      .then((sessions) => alive && setSources((s) => ({ ...s, sessions })))
      .catch(() => undefined);
    void api
      .projects()
      .then((r) => alive && setSources((s) => ({ ...s, projects: r.projects })))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [open, active, api]);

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
    if (target.kind === "quelle") shell.jumpToSource(target);
    else if (target.kind === "statusnotiz") {
      deviceSession.set("ancientvoid.open-status-note", target.sessionId);
      runClientStep({ op: "session.open", sessionId: target.sessionId, hostId: target.hostId });
      shell.requestOpenStatusNote();
    } else if (target.kind === "session")
      runClientStep({ op: "session.open", sessionId: target.sessionId, hostId: target.hostId });
    else if (target.kind === "datei")
      runClientStep({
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
    const openGrid = () => openWorkspaceContent({ sessionId: "", content: { kind: "search" } });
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
    else if (!open) {
      setPlan(null);
      setResults(null);
      setMessage("");
      setAnswers({});
    }
  }, [open, active]);

  const execute = async (p: CommandPlan) => {
    setBusy(true);
    try {
      const first = p.steps[0];
      if (first?.op === "field.fill") {
        const id = String(first.args.field) as CommandsFieldId;
        const f = shell.field(id);
        if (!f) throw new Error(tCommands("commands.field_not_open"));
        setEdit({
          field: id,
          before: f.get(),
          after: String(first.args.text),
          label: tCommands("commands.registered"),
          applied: true,
        });
        f.set(String(first.args.text));
        setResults([{ op: first.op, ok: true, detail: tCommands("commands.registered_not_sent") }]);
        return;
      }
      if (first?.op === "field.transform") {
        const id = String(first.args.field) as CommandsFieldId;
        const f = shell.field(id);
        if (!f) throw new Error(tCommands("commands.field_not_open"));
        const before = f.get();
        const out = await api.commandTransform(before, String(first.args.transform));
        setEdit({
          field: id,
          before,
          after: out.text,
          label: `${TRANSFORM_TEXT[String(first.args.transform)] ?? tCommands("commands.tr_edit")} · ${out.provider} ${out.model} · ${(out.latencyMs / 1000).toFixed(1)} s`,
          applied: false,
        });
        return;
      }
      const res = await api.commandExecute(p.id, shell.commandContext());
      for (const r of res.results) if (r.client) r.detail = runClientStep(r.client) || r.detail;
      setResults(res.results);
      if (!embedded && res.results.every((r) => r.ok) && p.steps.every((s) => s.risk === "read"))
        setOpen(false);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : tCommands("commands.failed_fallback"));
    } finally {
      setBusy(false);
    }
  };

  const submit = async (withAnswers = answers) => {
    if (!text.trim()) return;
    setBusy(true);
    setMessage("");
    setResults(null);
    setEdit(null);
    try {
      const p = await api.commandPlan(
        text.trim(),
        shell.commandContext(),
        Object.keys(withAnswers).length ? withAnswers : undefined,
      );
      setPlan(p);
      if (
        !p.question &&
        !p.refusal &&
        p.steps.length > 0 &&
        p.steps.every((s) => s.risk === "read" && !s.op.startsWith("field."))
      )
        await execute(p);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : tCommands("commands.plan_failed"));
    } finally {
      setBusy(false);
    }
  };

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
            void submit({});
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
          onSubmit={(next) => void submit(next)}
          onExecute={(p) => void execute(p)}
          onEdit={setEdit}
          onExample={setText}
          examples={EXAMPLES}
        />
      </div>
    </>
  );
}
