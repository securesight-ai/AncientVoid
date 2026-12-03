import { useMemo } from "preact/hooks";
import type { ComponentChildren } from "preact";
import type { FieldId } from "../../shared/command-context.ts";
import type { AttachmentRecord } from "../../shared/api.ts";
import type { PromptRecommendation } from "@ancientvoid/contracts";
import type { SlashCommand } from "./application/slash.ts";
import { createComposerHttpClient } from "./infrastructure/api.ts";
import { useComposerField } from "./application/useComposerField.ts";
import { usePromptHistory } from "./application/usePromptHistory.ts";
import { useSlash } from "./application/useSlash.ts";
import { useEnhance } from "./application/useEnhance.ts";
import { ComposerView } from "./presentation/ComposerView.tsx";

/**
 * T1.5-6 — shared prompt-entry surface (new session + reply).
 * T101.26: Composition ≤300 Z.; Hooks in application/, UI in presentation/.
 */
export function Composer({
  value,
  onChange,
  placeholder,
  disabled,
  adapter,
  project,
  extraActions,
  onUseRecommendation,
  attachments,
  onAttachmentsChange,
  sourceTarget,
  fieldId,
  onSubmit,
  adapterEnhance,
  commands,
  commandScope,
  historyScope,
  historyTick,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  disabled?: boolean;
  adapter: string;
  project: string;
  extraActions?: ComponentChildren;
  onUseRecommendation?: (item: { kind: "skill" | "agent"; name: string }) => void;
  attachments?: AttachmentRecord[];
  onAttachmentsChange?: (next: AttachmentRecord[]) => void;
  sourceTarget?: string;
  fieldId?: FieldId;
  onSubmit?: () => void;
  adapterEnhance?: boolean;
  commands?: readonly SlashCommand[];
  commandScope?: "start" | "steer";
  historyScope?: string;
  historyTick?: number;
}) {
  const api = useMemo(() => createComposerHttpClient(), []);
  const field = useComposerField({ api, value, onChange, fieldId });
  const history = usePromptHistory({
    historyScope,
    historyTick,
    value,
    onChange,
    inputRef: field.inputRef,
  });
  const slash = useSlash({ value, commands, commandScope });
  const enhance = useEnhance({
    api,
    adapter,
    project,
    value,
    onChange,
    adapterEnhance,
    onUseRecommendation,
  });

  return (
    <ComposerView
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      disabled={disabled}
      adapter={adapter}
      project={project}
      extraActions={extraActions}
      attachments={attachments}
      onAttachmentsChange={onAttachmentsChange}
      sourceTarget={sourceTarget}
      fieldId={fieldId}
      onSubmit={onSubmit}
      historyScope={historyScope}
      {...field}
      {...history}
      {...slash}
      {...enhance}
    />
  );
}

export type { PromptRecommendation, SlashCommand };
