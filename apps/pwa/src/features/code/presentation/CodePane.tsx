import { t } from "../../../shared/i18n/index.ts";
import { useCodeFrame } from "../application/frame-context.ts";
import { useCodePane } from "../application/use-code-pane.ts";
import type { CodeTarget } from "../application/ports.ts";
import { Button } from "../../../shared/ui/index.ts";
import { ActionsPanel } from "./ActionsPanel.tsx";
import { FileView } from "./FileView.tsx";
import { IdentityLine } from "./IdentityLine.tsx";
import { tCode } from "../i18n.ts";

/**
 * T7.6: code in the session's worktree — local search (text or symbol),
 * a viewer with line anchors (`…/code/<path>:L<n>`), and the registered
 * actions (tests, git, tools) with their status and output.
 */
export function CodePane({
  sessionId,
  hostId,
  initial,
  onOpenDiff,
  active = true,
}: {
  sessionId: string;
  hostId: string | null;
  initial?: CodeTarget;
  onOpenDiff: () => void;
  active?: boolean;
}) {
  const codeFrame = useCodeFrame();
  const shell = codeFrame.shell;
  const { query, setQuery, mode, setMode, result, error, busy, file, line, openFile, search, setLineAt, closeFile } = useCodePane(sessionId, hostId, initial, active);

  if (file) {
    return (
      <FileView
        file={file}
        line={line}
        onLine={setLineAt}
        onBack={closeFile}
        onOpenDiff={onOpenDiff}
      />
    );
  }

  return (
    <div class="code-pane">
      <form
        class="code-search"
        onSubmit={(e) => {
          e.preventDefault();
          void search();
        }}
      >
        <input
          type="search"
          value={query}
          placeholder={mode === "symbol" ? "Funktion, Klasse …" : "Text im Code…"}
          aria-label={tCode("code.search_code")}
          onInput={(e) => setQuery((e.target as HTMLInputElement).value)}
          onFocus={() => shell.touchField("code_query")}
        />
        <Button type="submit" disabled={busy || !query.trim()} variant="primary">
          {busy ? "sucht…" : "Suchen"}
        </Button>
      </form>
      <div class="filter-bar">
        <button type="button" class={`chip ${mode === "symbol" ? "active" : ""}`} onClick={() => setMode("symbol")}>
          {tCode("code.symbol")}
        </button>
        <button type="button" class={`chip ${mode === "text" ? "active" : ""}`} onClick={() => setMode("text")}>
          {tCode("code.text")}
        </button>
      </div>
      {error && <div class="reply-error">{error}</div>}
      {result && (
        <div class="code-results">
          <IdentityLine identity={result.identity} />
          {result.matches.length === 0 ? (
            <div class="ui-empty">{tCode("code.no_hits")}</div>
          ) : (
            result.matches.map((m) => (
              <button
                key={`${m.path}:${m.line}:${m.column}`}
                type="button"
                class={`code-hit ${m.kind}`}
                onClick={() => void openFile(m.path, m.line)}
              >
                <span class="code-hit-where">
                  {m.path}:{m.line}
                  {m.kind === "definition" && <span class="code-hit-def">{tCode("code.definition")}</span>}
                </span>
                <code>{m.text.trim()}</code>
              </button>
            ))
          )}
          {result.truncated && (
            <div class="dim">
              {tCode("code.more_than")} {result.matches.length} {tCode("code.hits_refine")}
            </div>
          )}
          <div class="dim code-engine">
            {t("session.local_dash")} {result.engine}
          </div>
        </div>
      )}
      <ActionsPanel sessionId={sessionId} hostId={hostId} active={active} />
    </div>
  );
}
