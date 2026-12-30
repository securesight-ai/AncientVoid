import type { ComponentChildren, RefObject } from "preact";
import type { PromptRecommendation } from "@ancientvoid/contracts";
import { Button } from "../../../shared/ui/index.ts";
import { imageFilesFrom, imagePathsFrom } from "../domain/paste-images.ts";
import { useComposerFrame } from "../application/frame-context.ts";
import { applySuggestion, type SlashCommand } from "../application/slash.ts";
import type {
  ComposerAttachment,
  ComposerClient,
  ComposerFieldId,
  EnhancePreview,
} from "../application/ports.ts";
import { ComposerHistory } from "./ComposerHistory.tsx";
import { useEntwurfRückgängig } from "../application/use-entwurf-rueckgaengig.ts";
import { EnhancePreviewBlock } from "./EnhancePreview.tsx";
import { ComposerActions } from "./ComposerActions.tsx";
import { SkillRecommendCard } from "./SkillRecommendCard.tsx";
import { tComposer } from "../i18n.ts";

export type ComposerViewModel = {
  api: ComposerClient;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  disabled?: boolean;
  adapter: string;
  project: string;
  extraActions?: ComponentChildren;
  historyLead?: ComponentChildren;
  attachments?: ComposerAttachment[];
  onAttachmentsChange?: (next: ComposerAttachment[]) => void;
  hostId?: string | null;
  sourceTarget?: string;
  fieldId?: ComposerFieldId;
  onSubmit?: () => void;
  inputRef: RefObject<HTMLTextAreaElement | null>;
  handle: { get: () => string; set: (t: string) => void };
  expanded: boolean;
  setExpanded: (v: boolean | ((e: boolean) => boolean)) => void;
  touched: boolean;
  setTouched: (v: boolean) => void;
  pfadHinweis: string;
  ausPfadenEinhaengen: (pfade: string[]) => Promise<void>;
  historyScope?: string;
  verlauf: string[];
  verlaufIndex: number;
  verlaufOffen: boolean;
  setVerlaufOffen: (v: boolean | ((o: boolean) => boolean)) => void;
  imVerlaufBlättern: (richtung: "zurück" | "vor") => boolean;
  eintragNehmen: (eintrag: string) => void;
  escapeVerlauf: () => boolean;
  suggestions: readonly SlashCommand[];
  slashHint: string | null;
  slashIndex: number;
  setSlashIndex: (v: number | ((i: number) => number)) => void;
  enhanceSupported: boolean;
  enhancing: boolean;
  enhanceError: string;
  preview: EnhancePreview | null;
  recommendation: PromptRecommendation | null;
  setRecommendation: (r: PromptRecommendation | null) => void;
  recommendError: string;
  recommendBusy: boolean;
  enhance: () => void;
  acceptEnhanced: () => void;
  keepOriginal: () => void;
  applyRecommendation: (persist: boolean, next?: PromptRecommendation | null) => void;
  recommendNote: (item: PromptRecommendation) => string;
};

export function ComposerView(m: ComposerViewModel) {
  const composerFrame = useComposerFrame();
  // Rückgängig in Bewegungen statt Zeichen — dieselbe Regel wie im Chat.
  useEntwurfRückgängig({ value: m.value, onChange: m.onChange, inputRef: m.inputRef });
  const {
    value,
    onChange,
    placeholder,
    disabled,
    inputRef,
    handle,
    expanded,
    touched,
    setTouched,
    pfadHinweis,
    ausPfadenEinhaengen,
    historyScope,
    fieldId,
    onSubmit,
    onAttachmentsChange,
    suggestions,
    slashHint,
    slashIndex,
    setSlashIndex,
    enhanceError,
    recommendError,
    recommendation,
    preview,
    imVerlaufBlättern,
    escapeVerlauf,
  } = m;

  return (
    <div
      class={`composer${expanded ? " expanded" : ""}${!touched && !value.trim() && !expanded ? " compact" : ""}`}
      onFocusIn={(e) => {
        if (e.target === inputRef.current) setTouched(true);
      }}
      onPaste={(e) => {
        if (disabled || !onAttachmentsChange) return;
        const bilder = imageFilesFrom(e.clipboardData);
        if (bilder.length > 0) {
          e.preventDefault();
          for (const bild of bilder) composerFrame.shell.requestAttach(bild);
          return;
        }
        const pfade = imagePathsFrom(e.clipboardData);
        if (pfade.length === 0) return;
        e.preventDefault();
        void ausPfadenEinhaengen(pfade);
      }}
      onDragOver={(e) => {
        if (disabled || !onAttachmentsChange) return;
        const typen = Array.from(e.dataTransfer?.types ?? []);
        if (typen.includes("Files") || typen.includes("text/uri-list")) e.preventDefault();
      }}
      onDrop={(e) => {
        if (disabled || !onAttachmentsChange) return;
        const bilder = imageFilesFrom(e.dataTransfer);
        if (bilder.length > 0) {
          e.preventDefault();
          for (const bild of bilder) composerFrame.shell.requestAttach(bild);
          return;
        }
        const pfade = imagePathsFrom(e.dataTransfer);
        if (pfade.length === 0) return;
        e.preventDefault();
        void ausPfadenEinhaengen(pfade);
      }}
    >
      {historyScope ? (
        <ComposerHistory
          verlauf={m.verlauf}
          verlaufIndex={m.verlaufIndex}
          verlaufOffen={m.verlaufOffen}
          setVerlaufOffen={m.setVerlaufOffen}
          eintragNehmen={m.eintragNehmen}
          lead={m.historyLead}
        />
      ) : null}
      <div class="composer-card">
        <textarea
          ref={inputRef}
          class="composer-input"
          data-shortcut={fieldId === "reply" ? "composer.focus" : undefined}
          value={value}
          onInput={(e) => onChange((e.target as HTMLTextAreaElement).value)}
          placeholder={placeholder}
          disabled={disabled}
          rows={2}
          onFocus={() => {
            if (!fieldId) return;
            composerFrame.shell.registerField(fieldId, handle);
            composerFrame.shell.touchField(fieldId);
          }}
          onKeyDown={(e) => {
            if (suggestions.length > 0) {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setSlashIndex((i) => (i + 1) % suggestions.length);
                return;
              }
              if (e.key === "ArrowUp") {
                e.preventDefault();
                setSlashIndex((i) => (i - 1 + suggestions.length) % suggestions.length);
                return;
              }
              if (e.key === "Enter" && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                e.preventDefault();
                onChange(applySuggestion(value, suggestions[slashIndex] ?? suggestions[0]!));
                return;
              }
            }
            if (e.key === "ArrowUp" || e.key === "ArrowDown") {
              if (imVerlaufBlättern(e.key === "ArrowUp" ? "zurück" : "vor")) e.preventDefault();
              return;
            }
            if (e.key === "Escape" && escapeVerlauf()) {
              e.preventDefault();
              return;
            }
            if (onSubmit && (e.metaKey || e.ctrlKey) && e.key === "Enter" && !disabled) {
              e.preventDefault();
              onSubmit();
            }
          }}
          title={onSubmit ? tComposer("composer.send_hint") : undefined}
        />
        {suggestions.length > 0 && (
          <div class="composer-notice" role="listbox" aria-label={tComposer("composer.commands")}>
            {suggestions.map((c, i) => (
              <Button
                key={c.name}
                role="option"
                aria-selected={i === slashIndex}
                style="margin: 2px 4px 2px 0"
                onClick={() => onChange(applySuggestion(value, c))}
                variant="primary"
              >
                {c.name} — {c.description}
              </Button>
            ))}
          </div>
        )}
        {slashHint && <div class="composer-notice dim">{slashHint}</div>}
        {pfadHinweis && <div class="composer-notice err">{pfadHinweis}</div>}
        {enhanceError && <div class="composer-notice err">{enhanceError}</div>}
        {recommendError && !recommendation && <div class="composer-notice err">{recommendError}</div>}

        {preview && (
          <EnhancePreviewBlock
            preview={preview}
            recommendation={recommendation}
            recommendError={recommendError}
            recommendBusy={m.recommendBusy}
            project={m.project}
            adapter={m.adapter}
            value={value}
            keepOriginal={m.keepOriginal}
            acceptEnhanced={m.acceptEnhanced}
            recommendNote={m.recommendNote}
            setRecommendation={m.setRecommendation}
            applyRecommendation={m.applyRecommendation}
            api={m.api}
          />
        )}

        {!preview && recommendation && (
          <SkillRecommendCard
            key={`${recommendation.mode}:${recommendation.kind}:${recommendation.name}`}
            recommendation={recommendation}
            project={m.project}
            adapter={m.adapter}
            prompt={value}
            busy={m.recommendBusy}
            noteFor={m.recommendNote}
            error={recommendError}
            onDismiss={() => m.setRecommendation(null)}
            onUse={(persist, next) => void m.applyRecommendation(persist, next)}
            api={m.api}
          />
        )}

        <ComposerActions
          value={value}
          onChange={onChange}
          disabled={disabled}
          attachments={m.attachments}
          onAttachmentsChange={onAttachmentsChange}
          hostId={m.hostId}
          sourceTarget={m.sourceTarget}
          expanded={expanded}
          setExpanded={m.setExpanded}
          enhancing={m.enhancing}
          enhanceSupported={m.enhanceSupported}
          project={m.project}
          enhance={() => void m.enhance()}
          extraActions={m.extraActions}
        />
      </div>
    </div>
  );
}
