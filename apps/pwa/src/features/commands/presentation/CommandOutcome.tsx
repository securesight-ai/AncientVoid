import { t, type I18nKey } from "../../../shared/i18n/index.ts";
import { Button, Chip } from "../../../shared/ui/index.ts";
import type { CommandPlan, CommandsFieldId, StepResult } from "../application/ports.ts";
import { useCommandsFrame } from "../application/frame-context.ts";
import { tCommands } from "../i18n.ts";

const RISK_TEXT = {
  read: tCommands("commands.read"),
  write: tCommands("commands.change"),
  destructive: tCommands("commands.destructive"),
} as const;

export function CommandOutcome(props: {
  plan: CommandPlan | null;
  message: string;
  results: StepResult[] | null;
  edit: {
    field: CommandsFieldId;
    before: string;
    after: string;
    label: string;
    applied: boolean;
  } | null;
  answers: Record<string, string>;
  busy: boolean;
  text: string;
  onAnswers: (next: Record<string, string>) => void;
  onSubmit: (withAnswers: Record<string, string>) => void;
  onExecute: (plan: CommandPlan) => void;
  onEdit: (
    next: {
      field: CommandsFieldId;
      before: string;
      after: string;
      label: string;
      applied: boolean;
    } | null,
  ) => void;
  onExample: (ex: string) => void;
  examples: readonly I18nKey[];
}) {
  const commandsFrame = useCommandsFrame();
  const {
    plan,
    message,
    results,
    edit,
    busy,
    text,
    onAnswers,
    onSubmit,
    onExecute,
    onEdit,
    onExample,
    examples,
  } = props;
  const shell = commandsFrame.shell;
  const writes = plan && plan.steps.some((s) => s.risk !== "read");

  return (
    <>
      {!plan && !message && !text.trim() && (
        <div class="command-examples dim">
          {examples.map((ex) => (
            <Chip key={ex} onClick={() => onExample(t(ex).replace(/…/g, "").replace(/: $/, ": "))}>
              {t(ex)}
            </Chip>
          ))}
          {shell.phrases().map((phrase) => <Chip key={phrase} onClick={() => onExample(phrase)}>{phrase}</Chip>)}
          <div class="command-field">
            {tCommands("commands.text_field")} {shell.currentField() ?? tCommands("commands.none_open")}
          </div>
        </div>
      )}
      {message && <div class="reply-error">{message}</div>}
      {plan?.refusal && <div class="command-refusal">{plan.refusal}</div>}
      {plan?.question && (
        <div class="command-question">
          <div>{plan.question.question}</div>
          <div class="command-options">
            {plan.question.options.map((o) => (
              <Chip
                key={o.value}
                onClick={() => {
                  const next = { ...props.answers, [plan.question!.param]: o.value };
                  onAnswers(next);
                  onSubmit(next);
                }}
              >
                {o.label}
              </Chip>
            ))}
          </div>
        </div>
      )}
      {plan && plan.steps.length > 0 && !results && !edit && (
        <div class="command-plan">
          {plan.steps.map((s, i) => (
            <div key={i} class={`command-step risk-${s.risk}`}>
              <span class="command-risk">{RISK_TEXT[s.risk]}</span>
              <span>{s.summary}</span>
            </div>
          ))}
          <div class="dim command-planner">
            {plan.planner === "model" ? tCommands("commands.understood_model") : tCommands("commands.understood_rule")}{" "}
            {tCommands("commands.target_verified")}
          </div>
          {writes || plan.steps[0]?.op.startsWith("field.") ? (
            <Button data-run disabled={busy} onClick={() => void onExecute(plan)} variant="primary">
              {busy ? "…" : t("code.run")}
            </Button>
          ) : null}
        </div>
      )}
      {results && (
        <div class="command-results">
          {results.map((r, i) => (
            <div key={i} class={`command-result ${r.ok ? "ok" : "failed"}`}>
              {r.ok ? "✓" : "✗"} {r.detail}
            </div>
          ))}
        </div>
      )}
      {edit && (
        <div class="command-edit">
          <div class="dim">{edit.label}</div>
          <div class="command-diff">
            <div>
              <div class="dim">{tCommands("commands.before")}</div>
              <div class="command-before">{edit.before || tCommands("commands.empty_paren")}</div>
            </div>
            <div>
              <div class="dim">{tCommands("commands.after")}</div>
              <div class="command-after">{edit.after}</div>
            </div>
          </div>
          <div class="row" style="gap: 8px">
            {!edit.applied ? (
              <>
                <Button
                  onClick={() => {
                    shell.field(edit.field)?.set(edit.after);
                    onEdit({ ...edit, applied: true });
                  }}
                  variant="primary"
                >
                  {t("common.apply")}
                </Button>
                <Button onClick={() => onEdit(null)}>{t("composer.discard")}</Button>
              </>
            ) : (
              <Button
                onClick={() => {
                  shell.field(edit.field)?.set(edit.before);
                  onEdit({ ...edit, applied: false });
                }}
              >
                {t("session.undo")}
              </Button>
            )}
          </div>
        </div>
      )}
    </>
  );
}
