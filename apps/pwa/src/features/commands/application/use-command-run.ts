import { useState } from "preact/hooks";
import { useCommandsFrame } from "./frame-context.ts";
import { useCommandCalls } from "./use-command-calls.ts";
import type { CommandPlan, CommandsFieldId, StepResult } from "./ports.ts";
import { tCommands } from "../i18n.ts";

export type CommandEdit = {
  field: CommandsFieldId;
  before: string;
  after: string;
  label: string;
  applied: boolean;
};

type ClientStep = Record<string, string | number | boolean | null>;

const TRANSFORM_TEXT: Record<string, string> = {
  correct: tCommands("commands.tr_correct"),
  shorten: tCommands("commands.tr_shorten"),
  translate_en: tCommands("commands.tr_en"),
  translate_de: tCommands("commands.tr_de"),
  improve: tCommands("commands.tr_improve"),
};

/** T9.4 (ADR-0027): planen und ausführen. Reines Lesen läuft sofort, alles andere zeigt erst den Plan und wartet
 * auf `execute`. `runClient` führt einen Schritt aus, den der Hub dem Gerät überlässt (liefert den Detailtext);
 * `onReadDone` meldet, dass ein reiner Lese-Plan ohne Fehler durchlief (die Leiste schließt sich dann). */
export function useCommandRun(embedded: boolean, runClient: (step: ClientStep) => string, onReadDone: (plan: CommandPlan) => void) {
  const { shell } = useCommandsFrame();
  const calls = useCommandCalls();
  const [plan, setPlan] = useState<CommandPlan | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [results, setResults] = useState<StepResult[] | null>(null);
  const [edit, setEdit] = useState<CommandEdit | null>(null);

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
        const out = await calls.transform(before, String(first.args.transform));
        setEdit({
          field: id,
          before,
          after: out.text,
          label: `${TRANSFORM_TEXT[String(first.args.transform)] ?? tCommands("commands.tr_edit")} · ${out.provider} ${out.model} · ${(out.latencyMs / 1000).toFixed(1)} s`,
          applied: false,
        });
        return;
      }
      const res = await calls.execute(p.id);
      for (const r of res.results) if (r.client) r.detail = runClient(r.client) || r.detail;
      setResults(res.results);
      if (!embedded && res.results.every((r) => r.ok) && p.steps.every((s) => s.risk === "read")) onReadDone(p);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : tCommands("commands.failed_fallback"));
    } finally {
      setBusy(false);
    }
  };

  /** Den Text planen; ein reiner Lese-Plan ohne Rückfrage läuft gleich. */
  const submit = async (text: string, withAnswers = answers) => {
    if (!text.trim()) return;
    setBusy(true);
    setMessage("");
    setResults(null);
    setEdit(null);
    try {
      const p = await calls.plan(text.trim(), Object.keys(withAnswers).length ? withAnswers : undefined);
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

  /** Die Leiste ist zu: Plan, Ergebnis, Meldung und Antworten verfallen. */
  const reset = () => {
    setPlan(null);
    setResults(null);
    setMessage("");
    setAnswers({});
  };

  return { plan, answers, setAnswers, busy, message, results, edit, setEdit, execute, submit, reset };
}
