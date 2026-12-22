import { t } from "../../../shared/i18n/index.ts";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { DiagnosticsResult, FileMeta } from "@ancientvoid/contracts";
import type { FilesApi } from "../application/ports.ts";
import { useFilesFrame } from "../application/frame-context.ts";
import { FEEDBACK_MAX_LINES, HIGHLIGHT_MAX_CHARS, HLJS_LANGUAGES } from "../domain/render-model.ts";
import { useSourceView, type Jump } from "../application/use-source-view.ts";
import { Button, EmptyState } from "../../../shared/ui/index.ts";
import { tFiles } from "../i18n.ts";

export type { Jump };

/**
 * EPIC-P46 T46.7 (ADR-0058 §7): Text mit Zeilennummern, Syntaxfarben (nur Darstellung), Zeilensprung und Suche über
 * die ganze Datei (hostseitig). Genau ein Abschnitt im DOM; jeder Abschnitt ist an die Revision gebunden.
 *
 * `compact` (P49): Werkzeuge auf Abruf, Blättern nur bei mehreren Abschnitten.
 */
export function SourceView({ api, target, meta, onStale, diagnostics, jump, onFeedbackAdded, compact = false, toolsOpen = false }: { api: FilesApi; target: string; meta: FileMeta; onStale: () => void; diagnostics: DiagnosticsResult | null; jump: Jump | null; onFeedbackAdded?: () => void; compact?: boolean; toolsOpen?: boolean }) {
  const filesFrame = useFilesFrame();
  const [wrap, setWrap] = useState(true);
  const [sel, setSel] = useState<{ a: number; b: number } | null>(null);
  const [goto, setGoto] = useState("");
  const [query, setQuery] = useState("");
  const [cs, setCs] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const view = useSourceView({ api, target, meta, onStale, jump });
  const { page, error, offlineNote, lines, colored, focus, findNote, trail, jumpTo, find, hasFind, resetFind, prev, goToOffset } = view;

  useEffect(() => {
    if (!focus || !page) return;
    body.current?.querySelector(`[data-line="${focus.line}"]`)?.scrollIntoView({ block: "center" });
  }, [focus, page]);

  const perLine = useMemo(() => {
    const map = new Map<number, string>();
    if (diagnostics && diagnostics.revision === meta.revision) {
      for (const d of diagnostics.diagnostics) if (d.path === meta.path) map.set(d.line, `${d.severity}: ${d.message.split("\n")[0]}`);
    }
    return map;
  }, [diagnostics, meta.revision, meta.path]);

  if (error) return <div class="files-error" role="alert">{error}</div>;
  if (!page) return <EmptyState text={t("common.loading")} />;
  const first = page.startLine ?? 1;
  const selRange = sel ? { from: Math.min(sel.a, sel.b), to: Math.max(sel.a, sel.b) } : null;

  const addFeedback = (withDiagnostic?: boolean) => {
    if (!selRange) return;
    const diag = withDiagnostic ? diagnostics?.diagnostics.find((d) => d.path === meta.path && d.line >= selRange.from && d.line <= selRange.to) : undefined;
    filesFrame.basket.add({
      path: meta.path,
      revision: meta.revision,
      startLine: selRange.from,
      endLine: Math.min(selRange.to, selRange.from + FEEDBACK_MAX_LINES - 1),
      note: "",
      ...(diag ? { diagnostic: { code: diag.code, message: diag.message, source: diag.source } } : {}),
    }, lines.slice(selRange.from - first, Math.min(selRange.to, selRange.from + FEEDBACK_MAX_LINES - 1) - first + 1).join("\n"));
    setSel(null);
    onFeedbackAdded?.();
  };

  const rows = lines.map((text, i) => {
    const n = first + i;
    const inSel = selRange && n >= selRange.from && n <= selRange.to;
    const html = colored?.[i];
    const f = focus && focus.line === n ? focus : null;
    // Spaltenmarke: nur auf ungefärbtem Text exakt (UTF-16-Spalte = JS-Index + 1); gefärbt bleibt die Zeile markiert.
    let content;
    if (f?.column && colored === null) {
      const c = f.column - 1;
      content = <>{text.slice(0, c)}<mark class="file-col-mark">{text.slice(c, c + (f.length ?? 1)) || " "}</mark>{text.slice(c + (f.length ?? 1))}</>;
    } else if (html !== undefined) content = <span dangerouslySetInnerHTML={{ __html: html }} />;
    else content = text;
    return (
      <div key={n} data-line={n} class={`file-line${inSel ? " sel" : ""}${f ? " focus" : ""}${perLine.has(n) ? " has-diag" : ""}`} title={perLine.get(n)}>
        {!compact && (
          <button
            type="button"
            class="file-ln"
            aria-label={`Zeile ${n} auswählen`}
            onClick={(e) => setSel(e.shiftKey && sel ? { a: sel.a, b: n } : { a: n, b: n })}
          >
            {n}
          </button>
        )}
        <span class="file-lt">{content === "" ? " " : content}</span>
      </div>
    );
  });

  // Die ganze Datei ist geladen und niemand hat geblättert: Zeilen-/Byte-Sprung und Vor-/Zurück haben nichts zu melden.
  const whole = page.nextOffset === null && page.offset === meta.bomBytes && trail.length === 0;

  return (
    <>
      {(!compact || toolsOpen) && (
        <div class="file-tools">
          <input class="file-pager-jump" inputMode="numeric" placeholder={tFiles("files.line")} aria-label={tFiles("files.jump_line")} value={goto} onInput={(e) => setGoto((e.target as HTMLInputElement).value)} onKeyDown={(e) => { if (e.key === "Enter" && /^\d+$/.test(goto) && Number(goto) > 0) void jumpTo(Number(goto)); }} />
          <input class="file-find" placeholder={tFiles("files.search_whole")} aria-label={tFiles("files.search_in_file")} value={query} onInput={(e) => { setQuery((e.target as HTMLInputElement).value); resetFind(); }} onKeyDown={(e) => { if (e.key === "Enter") void find(query, cs, hasFind() ? "next" : "start"); }} />
          <Button onClick={() => void find(query, cs, hasFind() ? "next" : "start")} disabled={!query}>{hasFind() ? "Weiter" : "Suchen"}</Button>
          <label class="dim"><input type="checkbox" checked={cs} onChange={(e) => { setCs((e.target as HTMLInputElement).checked); resetFind(); }} /> {tFiles("files.case")}</label>
          <label class="dim file-wrap"><input type="checkbox" checked={wrap} onChange={(e) => setWrap((e.target as HTMLInputElement).checked)} /> {tFiles("files.word_wrap")}</label>
          {selRange && (
            <Button onClick={() => addFeedback(false)} data-testid="file-feedback-add">{tFiles("files.line")}{selRange.from === selRange.to ? "" : "n"} {selRange.from === selRange.to ? selRange.from : `${selRange.from}–${selRange.to}`} {tFiles("files.to_feedback")}</Button>
          )}
        </div>
      )}
      {colored === null && page.text.length > HIGHLIGHT_MAX_CHARS && HLJS_LANGUAGES[meta.language] && <div class="dim file-note" data-testid="file-nocolor">{tFiles("files.syntax_off")} {HIGHLIGHT_MAX_CHARS.toLocaleString("de-DE")} {tFiles("files.characters")}</div>}
      {findNote && <div class="dim file-find-note" role="status" data-testid="file-find-note">{findNote}</div>}
      {offlineNote && <div class="dim file-note" role="status" data-testid="file-offline-range">{offlineNote}</div>}
      {(!compact || !whole) && (
        <div class="file-pager">
          <Button disabled={trail.length === 0} aria-label={tFiles("files.prev_section")} onClick={prev}>‹</Button>
          <span class="dim" data-testid="file-pager-range">
            {tFiles("files.line")} {first.toLocaleString("de-DE")}–{(first + Math.max(lines.length - 1, 0)).toLocaleString("de-DE")} {tFiles("files.bytes_frag")} {page.offset.toLocaleString("de-DE")}–{(page.offset + page.length).toLocaleString("de-DE")} {t("common.word_of")} {meta.bytes.toLocaleString("de-DE")}
            {page.nextOffset === null && " · Ende"}
          </span>
          <Button disabled={page.nextOffset === null} aria-label={tFiles("files.next_section")} onClick={() => goToOffset(page.nextOffset!)}>›</Button>
          <input class="file-pager-jump" inputMode="numeric" placeholder={tFiles("files.byte_offset")} aria-label={tFiles("files.jump_byte")} onKeyDown={(e) => { const v = (e.target as HTMLInputElement).value; if (e.key === "Enter" && /^\d+$/.test(v)) goToOffset(Math.max(Math.min(Number(v), Math.max(meta.bytes - 1, 0)), meta.bomBytes)) }} />
        </div>
      )}
      <div ref={body} class={`${wrap ? "file-code wrap" : "file-code"}${compact ? " file-code--compact" : ""}`} data-testid="file-text" tabIndex={0}>{rows}</div>
    </>
  );
}
