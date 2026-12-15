import { t } from "../../../shared/i18n/index.ts";
import { useEffect, useState } from "preact/hooks";
import type { FileMeta } from "@ancientvoid/contracts";
import { EmptyState } from "../../../shared/ui/index.ts";
import type { FilesApi } from "../application/ports.ts";
import { formatBytes } from "../domain/files-model.ts";
import type { RenderKind } from "../domain/render-kind.ts";
import { CSV_MAX_BYTES, guessDelimiter, jsonNodes, parseDelimited, parseMarkdown, parseNotebook } from "../domain/render-model.ts";
import { ArchiveView, OfficeView, SvgView } from "./binary-views.tsx";
import { MdBlockView, MermaidBlock } from "./markdown-view.tsx";
import { JsonTree, YamlTree } from "./tree-views.tsx";
import { tFiles } from "../i18n.ts";

/**
 * EPIC-P46 T46.6 (ADR-0058 §8): strukturierte Ansichten. Dateiinhalt wird nie als HTML interpretiert — Preact
 * erzeugt nur Text-Knoten; SVG läuft passiv als <img>, HTML in einem Sandbox-iframe ohne Rechte.
 */
/** Ganze Textdatei laden (Abschnitt für Abschnitt), mit Obergrenze — sonst ehrliche Meldung statt Teil-Ansicht. */
function useWholeText(api: FilesApi, target: string, meta: FileMeta, maxBytes: number, onStale: () => void) {
  const [state, setState] = useState<{ text: string } | { error: string } | null>(null);
  useEffect(() => {
    let alive = true;
    setState(null);
    if (meta.bytes > maxBytes) {
      setState({ error: `${formatBytes(meta.bytes)} sind für diese Ansicht zu groß (Grenze ${formatBytes(maxBytes)}). „Text“ liest die Datei abschnittsweise.` });
      return;
    }
    (async () => {
      let text = "";
      let offset = meta.bomBytes;
      for (let guard = 0; guard < 100; guard++) {
        const r = await api.codeRange(target, meta.path, { offset, rev: meta.revision, as: "text", encoding: meta.encoding });
        text += r.text ?? "";
        if (r.nextOffset === null) break;
        offset = r.nextOffset;
      }
      if (alive) setState({ text });
    })().catch((err) => {
      if (!alive) return;
      const message = err instanceof Error ? err.message : "Lesen fehlgeschlagen";
      if (/geändert/.test(message)) onStale();
      setState({ error: message });
    });
    return () => {
      alive = false;
    };
  }, [target, meta.path, meta.revision]);
  return state;
}

const MAX_TEXT_VIEW = 4 * 1024 * 1024;

export function RenderedView({ api, target, meta, kind, onStale }: { api: FilesApi; target: string; meta: FileMeta; kind: RenderKind; onStale: () => void }) {
  if (kind === "archive") return <ArchiveView api={api} target={target} meta={meta} />;
  if (kind === "office") return <OfficeView api={api} target={target} meta={meta} />;
  if (kind === "svg") return <SvgView api={api} target={target} meta={meta} />;
  return <TextRendered api={api} target={target} meta={meta} kind={kind} onStale={onStale} />;
}

function TextRendered({ api, target, meta, kind, onStale }: { api: FilesApi; target: string; meta: FileMeta; kind: Exclude<RenderKind, "archive" | "office" | "svg">; onStale: () => void }) {
  const state = useWholeText(api, target, meta, kind === "table" ? CSV_MAX_BYTES : MAX_TEXT_VIEW, onStale);
  if (!state) return <EmptyState text={t("common.loading")} />;
  if ("error" in state) return <div class="files-error" role="status">{state.error}</div>;
  const { text } = state;
  if (kind === "markdown") {
    const baseDir = meta.path.split("/").slice(0, -1).join("/");
    return (
      <div class="md-view" data-testid="md-view">
        {parseMarkdown(text).map((b, k) => (
          <MdBlockView key={k} block={b} bilder={{ api, target, baseDir }} />
        ))}
      </div>
    );
  }
  if (kind === "json") {
    try {
      return <div class="json-view" data-testid="json-view"><JsonTree node={jsonNodes(JSON.parse(text), "$")} open /></div>;
    } catch (err) {
      return <div class="files-error" role="status">{tFiles("files.no_valid_json")} {err instanceof Error ? err.message : "Syntaxfehler"}{tFiles("files.text_unchanged")}</div>;
    }
  }
  if (kind === "yaml") return <YamlTree text={text} />;
  if (kind === "mermaid") return <MermaidBlock source={text} />;
  if (kind === "table") {
    const rows = parseDelimited(text, guessDelimiter(meta.path, text.slice(0, 2000)));
    const shown = rows.slice(0, 2001);
    return (
      <div class="file-table-wrap" data-testid="csv-view">
        <table class="file-table"><tbody>{shown.map((r, k) => <tr key={k}>{r.map((c, j) => (k === 0 ? <th key={j}>{c}</th> : <td key={j}>{c}</td>))}</tr>)}</tbody></table>
        {rows.length > shown.length && <div class="dim">{rows.length - shown.length} {tFiles("files.more_lines")}</div>}
      </div>
    );
  }
  if (kind === "html") {
    const csp = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">`;
    return (
      <>
        <div class="dim file-note">{tFiles("files.secured_preview")}</div>
        <iframe class="file-html" title={meta.path} sandbox="" referrerPolicy="no-referrer" srcDoc={`${csp}${text}`} />
      </>
    );
  }
  const nb = parseNotebook(text);
  if (!nb.ok) return <div class="files-error" role="status">{nb.reason}</div>;
  return (
    <div class="nb-view" data-testid="notebook-view">
      <div class="dim file-note">{tFiles("files.read_only")}</div>
      {nb.cells.map((c, k) => (
        <section key={k} class={`nb-cell nb-${c.kind}`}>
          {c.kind === "markdown" ? <div class="md-view">{parseMarkdown(c.source).map((b, j) => <MdBlockView key={j} block={b} />)}</div> : <pre class="nb-src">{c.source}</pre>}
          {c.outputs.map((o, j) => (o.kind === "image" ? <img key={j} class="nb-img" src={o.dataUri} alt={`Ausgabe ${j + 1} von Zelle ${k + 1}`} /> : o.kind === "text" ? <pre key={j} class="nb-out">{o.text}</pre> : <div key={j} class="dim">{o.label}</div>))}
        </section>
      ))}
    </div>
  );
}
