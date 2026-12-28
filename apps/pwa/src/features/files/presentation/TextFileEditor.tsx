import type { FileMeta, FormatResult } from "@ancientvoid/contracts";
import { useMemo, useState } from "preact/hooks";
import { t } from "../../../shared/i18n/index.ts";
import { useFilesFrame } from "../application/frame-context.ts";
import { useFileEditor } from "../application/use-file-editor.ts";
import { indentOf, lineDiff } from "../domain/line-diff.ts";
import { Button, Chip, EmptyState } from "../../../shared/ui/index.ts";
import { tFiles } from "../i18n.ts";

const SIGN = { same: " ", add: "+", del: "-", gap: "⋯" };

function DiffView({ before, after }: { before: string; after: string }) {
  const lines = useMemo(() => lineDiff(before, after), [before, after]);
  if (!lines.length) return <EmptyState text={tFiles("files.edit_no_changes")} />;
  return (
    <pre class="file-edit-diff" data-testid="file-edit-diff" tabIndex={0} aria-label={tFiles("files.edit_changes")}>
      {lines.map((line, i) => <span key={i} class={`file-edit-line file-edit-${line.kind}`}>{SIGN[line.kind]} {line.text}{"\n"}</span>)}
    </pre>
  );
}

/** Was Formatieren oder die Prüfung beim Speichern ergeben hat, samt dem nächsten Schritt. */
function CheckNote({ check, busy, onSaveAnyway, onTrust, onUndo }: {
  check: FormatResult; busy: boolean; onSaveAnyway: (() => void) | null; onTrust: () => void; onUndo: (() => void) | null;
}) {
  const tool = check.tool ?? "";
  if (check.state === "syntax" && check.error) {
    return (
      <div class="files-error" role="alert" data-testid="file-check" data-state="syntax">
        {tFiles("files.format_syntax", { line: check.error.line, column: check.error.column, message: check.error.message })}{" "}
        {onSaveAnyway && <Button disabled={busy} onClick={onSaveAnyway}>{tFiles("files.save_anyway")}</Button>}
      </div>
    );
  }
  if (check.state === "untrusted") {
    return (
      <div class="files-stale" role="alert" data-testid="file-check" data-state="untrusted">
        {tFiles("files.format_untrusted", { tool })}{" "}
        <Button disabled={busy} onClick={onTrust}>{tFiles("files.format_trust")}</Button>
      </div>
    );
  }
  const text = {
    ok: onUndo ? tFiles("files.format_done", { tool }) : tFiles("files.format_clean", { tool }),
    no_tool: tFiles("files.format_no_tool", { tool }),
    off: tFiles("files.format_off"),
    unsupported: tFiles("files.format_unsupported"),
    timeout: tFiles("files.format_timeout", { tool }),
    failed: tFiles("files.format_tool_failed", { tool, detail: check.detail ?? "" }),
    syntax: check.detail ?? "",
  }[check.state];
  return (
    <div class="dim" role="status" data-testid="file-check" data-state={check.state}>
      {text}{" "}
      {onUndo && <Button disabled={busy} onClick={onUndo}>{tFiles("files.format_undo")}</Button>}
    </div>
  );
}

export function TextFileEditor({ target, path, meta, online, onCancel, onSaved }: {
  target: string; path: string; meta: FileMeta; online: boolean;
  onCancel: () => void; onSaved: () => void;
}) {
  const filesFrame = useFilesFrame();
  const editor = useFileEditor(filesFrame.apiFor(null), filesFrame.drafts, target, path, meta, online, onSaved);
  const { original, text, setText, error, busy, dirty, save, conflict, check, format, undoFormat } = editor;
  const [showDiff, setShowDiff] = useState(false);
  const indent = useMemo(() => (original === null ? null : indentOf(original)), [original]);

  return (
    <div class="file-editor">
      <div class="dim file-editor-facts" data-testid="file-editor-facts">
        <span class="mono">{path}</span>
        <span>{meta.encoding}{meta.bomBytes > 0 ? " BOM" : ""}</span>
        {meta.eol && meta.eol !== "none" && <span>{meta.eol.toUpperCase()}</span>}
        {indent !== null && <span>{indent === "tab" ? tFiles("files.indent_tabs") : tFiles("files.indent_spaces", { n: indent })}</span>}
        <span role="status">{dirty ? tFiles("files.edit_dirty") : ""}</span>
      </div>
      {error && <div class="files-error" role="alert">{error}</div>}
      {conflict && (
        <div class="files-stale" role="alert">
          {tFiles("files.edit_conflict")}{" "}
          <Button onClick={editor.keepMine}>{tFiles("files.edit_keep_mine")}</Button>{" "}
          <Button onClick={editor.takeTheirs}>{tFiles("files.edit_take_theirs")}</Button>
        </div>
      )}
      {original === null && !error && <EmptyState text={t("common.loading")} />}
      {original !== null && <textarea class="mono" aria-label={tFiles("files.edit_content")} value={text} readOnly={busy} spellcheck={false} onInput={(event) => setText(event.currentTarget.value)} />}
      {original !== null && ((showDiff && dirty) || conflict) && <DiffView before={original} after={text} />}
      {check && <CheckNote check={check} busy={busy} onSaveAnyway={dirty ? () => void save(true) : null} onTrust={() => { setShowDiff(true); void format(true); }} onUndo={undoFormat} />}
      <div class="file-editor-actions">
        <Chip disabled={!dirty} aria-pressed={showDiff} active={showDiff} onClick={() => setShowDiff(!showDiff)}>{tFiles("files.edit_changes")}</Chip>
        <Button disabled={original === null || busy || !online || conflict} title={tFiles("files.format_hint")} onClick={() => { setShowDiff(true); void format(); }}>{tFiles("files.format")}</Button>
        <Button disabled={busy} onClick={() => { if (!dirty || window.confirm(tFiles("files.edit_discard"))) { editor.discard(); onCancel(); } }}>{t("common.cancel")}</Button>
        <Button disabled={!dirty || busy || !online || conflict} onClick={() => void save()}>{t("common.save")}</Button>
      </div>
    </div>
  );
}
