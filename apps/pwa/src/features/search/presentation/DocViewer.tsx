import { createPortal } from "preact/compat";
import { useEffect, useRef, useState } from "preact/hooks";
import { t } from "../../../shared/i18n/index.ts";
import { Button, Markdown } from "../../../shared/ui/index.ts";
import type { ProjectFile, SearchClient } from "../application/ports.ts";
import { snippetAnchor } from "../domain/docs.ts";

/**
 * Strukturierte Dokumentansicht: gerendertes Markdown statt Code-Ansicht —
 * keine Zeilennummern, kein Syntax-Highlight (das hier ist Doku, nicht
 * Quelle). Aus einem Suchtreffer heraus wird der Abschnitt, der das
 * Snippet enthält, markiert und angesprungen.
 */
export function DocViewer({ api, project, path, snippet, onClose }: { api: SearchClient; project: string; path: string; snippet?: string; onClose: () => void }) {
  const [file, setFile] = useState<ProjectFile | null>(null);
  const [error, setError] = useState("");
  const bodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    setFile(null);
    setError("");
    api
      .searchFile(project, path)
      .then((f) => alive && setFile(f))
      .catch((err) => alive && setError(err instanceof Error ? err.message : "Dokument konnte nicht geladen werden"));
    return () => {
      alive = false;
    };
  }, [project, path]);

  // Erst nach dem Rendern: den Block suchen, der das Snippet enthält — der
  // Textkontext ist im DOM normalisiert (Whitespace kollabiert), weil
  // Markdown-Blöcke Zwischenräume beim Rendern verändern.
  useEffect(() => {
    if (!file || !snippet || !bodyRef.current) return;
    const anchor = snippetAnchor(snippet);
    if (!anchor) return;
    const norm = (s: string) => s.replace(/\s+/g, " ");
    const hit = [...bodyRef.current.querySelectorAll<HTMLElement>(".markdown > *")].find((el) =>
      norm(el.textContent ?? "").includes(anchor),
    );
    if (hit) {
      hit.classList.add("doc-hit");
      hit.scrollIntoView({ block: "center" });
    }
  }, [file, snippet]);

  // Ins <body>: Session-Stapelkontexte liegen unter dem festen Nyx-FAB —
  // ohne Portal blockiert der FAB „Schließen“ trotz höherem Overlay-z-index.
  return createPortal(
    <div class="file-viewer-overlay" onClick={onClose}>
      <div class="file-viewer" onClick={(e) => e.stopPropagation()}>
        <div class="file-viewer-head">
          <span class="mono">{path}</span>
          <Button onClick={onClose}>
            {t("common.close")}
          </Button>
        </div>
        <div class="file-viewer-body" ref={bodyRef}>
          {error && <div class="ui-empty">{error}</div>}
          {!error && !file && <div class="ui-empty">{t("common.loading")}</div>}
          {file && (
            <div class="doc-prose">
              <Markdown text={file.content} />
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
