import { useMemo } from "preact/hooks";
import type { ComponentChildren } from "preact";
import type { PromptRecommendation } from "@ancientvoid/contracts";
import type { ComposerAttachment, ComposerFieldId } from "../application/ports.ts";
import type { SlashCommand } from "../application/slash.ts";
import { useComposerFrame } from "../application/frame-context.ts";
import { useComposerField } from "../application/useComposerField.ts";
import { usePromptHistory } from "../application/usePromptHistory.ts";
import { useSlash } from "../application/useSlash.ts";
import { shellHint } from "../application/shell.ts";
import { useEnhance } from "../application/useEnhance.ts";
import { ComposerView } from "./ComposerView.tsx";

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
  historyLead,
  onUseRecommendation,
  attachments,
  onAttachmentsChange,
  hostId,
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
  /** EPIC-P119 T119.2: Fläche links vom Verlaufsknopf — der Aufrufer teilt ihr eine Zeile mit dem Verlauf. */
  historyLead?: ComponentChildren;
  onUseRecommendation?: (item: { kind: "skill" | "agent"; name: string }) => void;
  attachments?: ComposerAttachment[];
  onAttachmentsChange?: (next: ComposerAttachment[]) => void;
  hostId?: string | null;
  sourceTarget?: string;
  fieldId?: ComposerFieldId;
  onSubmit?: () => void;
  adapterEnhance?: boolean;
  commands?: readonly SlashCommand[];
  commandScope?: "start" | "steer";
  historyScope?: string;
  historyTick?: number;
}) {
  const composerFrame = useComposerFrame();
  const api = useMemo(() => composerFrame.createClient(), [composerFrame]);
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
      api={api}
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      disabled={disabled}
      adapter={adapter}
      project={project}
      extraActions={extraActions}
      historyLead={historyLead}
      attachments={attachments}
      onAttachmentsChange={onAttachmentsChange}
      hostId={hostId}
      sourceTarget={sourceTarget}
      fieldId={fieldId}
      onSubmit={onSubmit}
      historyScope={historyScope}
      {...field}
      {...history}
      {...slash}
      slashHint={slash.slashHint ?? shellHint(value)}
      {...enhance}
    />
  );
}

export type {  SlashCommand };
