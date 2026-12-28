import { t } from "../../../shared/i18n/index.ts";
import { useState } from "preact/hooks";
import { Button } from "../../../shared/ui/index.ts";
import { isYesNo, recommendedOption } from "../domain/option-heuristics.ts";
import type { ToolQuestion } from "../application/ports.ts";
import { tApprovals } from "../i18n.ts";

/**
 * T7.2/T21.4: Provider-Frage — hybrid wie die Harnesses.
 * `preselect` (EPIC-P43 T43.8): empfohlene Option vorgewählt; gesendet erst auf Tipp.
 * `oneTap`: einzelne Ja/Nein-Frage antwortet mit dem Tipp.
 */
export function QuestionForm({
  questions,
  busy,
  onAnswer,
  onReject,
  preselect = false,
  oneTap = false,
}: {
  questions: ToolQuestion[];
  busy: boolean;
  onAnswer: (answers: Record<string, string>) => void;
  onReject: () => void;
  preselect?: boolean;
  oneTap?: boolean;
}) {
  const [picked, setPicked] = useState<Record<string, string[]>>(() =>
    preselect
      ? Object.fromEntries(
          questions.flatMap((q) =>
            q.multiSelect || q.required === false
              ? []
              : [[q.question, [recommendedOption(q.options)].filter((l): l is string => l !== null)]],
          ),
        )
      : {},
  );
  const tapAnswers = oneTap && questions.length === 1 && !questions[0]!.multiSelect && isYesNo(questions[0]!.options);
  const [free, setFree] = useState<Record<string, string | undefined>>({});
  const pick = (q: ToolQuestion, label: string) => {
    if (busy) return;
    if (tapAnswers) {
      onAnswer({ [q.question]: label });
      return;
    }
    setFree((prev) => ({ ...prev, [q.question]: undefined }));
    setPicked((prev) => {
      const now = prev[q.question] ?? [];
      const next = q.multiSelect
        ? now.includes(label)
          ? now.filter((l) => l !== label)
          : [...now, label]
        : now.includes(label)
          ? []
          : [label];
      return { ...prev, [q.question]: next };
    });
  };
  const answers = Object.fromEntries(
    questions.flatMap((q) => {
      const answer = free[q.question]?.trim() || (picked[q.question] ?? []).join(", ");
      return answer ? [[q.question, answer]] : [];
    }),
  );
  const answered = Object.keys(answers).length;
  const complete = questions.every((q) => q.required === false || Object.hasOwn(answers, q.question));
  const send = () => {
    if (complete && !busy) onAnswer(answers);
  };
  const onKey = (q: ToolQuestion) => (e: KeyboardEvent) => {
    if ((e.target as HTMLElement).tagName === "INPUT" || e.ctrlKey || e.metaKey || e.altKey) return;
    const n = /^[1-9]$/.test(e.key) ? Number(e.key) - 1 : -1;
    if (n >= 0 && q.options[n]) {
      e.preventDefault();
      pick(q, q.options[n]!.label);
      // EPIC-P128 T128.12: nach der Ziffer weiter zur nächsten Frage, nach der letzten auf „Antworten“ — dann sendet Enter.
      const form = (e.currentTarget as HTMLElement).closest(".question-form");
      if (!q.multiSelect) requestAnimationFrame(() => form?.querySelector<HTMLElement>(".question:not(.answered) .choice, .approval-actions button:not(:disabled)")?.focus());
    }
  };
  return (
    <div class="question-form">
      {questions.length > 1 && (
        <div class="question-progress" aria-live="polite">
          {answered} {t("common.word_of")} {questions.length} {tApprovals("approvals.answered")}
        </div>
      )}
      {questions.map((q) => (
        <div key={q.question} class={`question${answers[q.question] ? " answered" : ""}`} onKeyDown={onKey(q)}>
          {q.header && <span class="question-header">{q.header}</span>}
          <div class="question-text">{q.question}</div>
          {q.required === false && <div class="question-hint dim">{tApprovals("approvals.optional")}</div>}
          {q.options.length > 0 && (
            <div class="question-hint dim">
              {q.multiSelect ? tApprovals("approvals.multiple_possible") : tApprovals("approvals.one_answer")} {tApprovals("approvals.key_hint")}
              {Math.min(q.options.length, 9)}
            </div>
          )}
          <div class="choice-row" role="group" aria-label={q.question}>
            {q.options.map((o, i) => {
              const on = (picked[q.question] ?? []).includes(o.label) && !free[q.question]?.trim();
              return (
                <button
                  key={o.label}
                  type="button"
                  aria-pressed={on}
                  class={`choice ${on ? "active" : ""}`}
                  title={o.description}
                  disabled={busy}
                  onClick={() => pick(q, o.label)}
                >
                  <span class="choice-index">{i + 1}</span>
                  <span class="choice-body">
                    <span data-testid="choice-label">{o.label}</span>
                    {o.description && <span class="choice-desc">{o.description}</span>}
                  </span>
                </button>
              );
            })}
          </div>
          {q.options.length > 0 && free[q.question] === undefined ? (
            <Button
              disabled={busy}
              onClick={() => {
                setPicked((prev) => ({ ...prev, [q.question]: [] }));
                setFree((prev) => ({ ...prev, [q.question]: "" }));
              }}
            >
              {tApprovals("approvals.own_answer")}
            </Button>
          ) : (
            <input
              class="question-free"
              aria-label={tApprovals("approvals.own_answer_q", { q: q.question })}
              placeholder={tApprovals("approvals.own_answer_ph")}
              value={free[q.question] ?? ""}
              disabled={busy}
              autoFocus={q.options.length > 0}
              onInput={(e) => setFree((prev) => ({ ...prev, [q.question]: (e.target as HTMLInputElement).value }))}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  send();
                }
              }}
            />
          )}
        </div>
      ))}
      {complete && answered > 0 && questions.length > 1 && (
        <ul class="question-summary dim" aria-label={t("approvals.summary")}>
          {questions
            .filter((q) => Object.hasOwn(answers, q.question))
            .map((q) => (
              <li key={q.question}>
                {q.question} → <strong>{answers[q.question]}</strong>
              </li>
            ))}
        </ul>
      )}
      <div class="approval-actions">
        <Button disabled={busy || !complete} onClick={send} variant="primary" class={busy ? "busy" : undefined}>
          {busy ? t("common.loading_dots") : t("approvals.answer_verb")}
        </Button>
        <Button disabled={busy} onClick={onReject} variant="danger">
          {t("approvals.decline")}
        </Button>
      </div>
    </div>
  );
}
