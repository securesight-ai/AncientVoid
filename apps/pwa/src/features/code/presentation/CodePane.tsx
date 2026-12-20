import { t } from "../../../shared/i18n/index.ts";
import { useCodeFrame } from "../application/frame-context.ts";
import type { CodeFile, CodeSearchResult, CodeTarget } from "../application/ports.ts";
import { useEffect, useRef, useState } from "preact/hooks";
import { Button } from "../../../shared/ui/index.ts";
import { ActionsPanel } from "./ActionsPanel.tsx";
import { FileView } from "./FileView.tsx";
import { IdentityLine } from "./IdentityLine.tsx";
import { deviceSession } from "../../../shared/session/device.ts";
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
  const activeRef = useRef(active);
  activeRef.current = active;
  const api = codeFrame.api.forHost(hostId);
  const shell = codeFrame.shell;
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<"text" | "symbol">("symbol");
  const [result, setResult] = useState<CodeSearchResult | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<CodeFile | null>(null);
  const [line, setLine] = useState<number | null>(initial?.line ?? null);

  const queryRef = useRef(query);
  queryRef.current = query;
  useEffect(
    () => (active ? shell.registerField("code_query", { get: () => queryRef.current, set: setQuery }) : undefined),
    [active],
  );
  useEffect(() => {
    const pending = JSON.parse(deviceSession.get("ancientvoid.pendingCodeSearch") ?? "null") as {
      sessionId?: string;
      text?: string;
    } | null;
    if (pending?.sessionId !== sessionId || !pending.text) return;
    deviceSession.remove("ancientvoid.pendingCodeSearch");
    setQuery(pending.text);
    setMode("symbol");
    void api
      .codeSearch(sessionId, pending.text, "symbol")
      .then(setResult)
      .catch((err) => setError(err instanceof Error ? err.message : "Suche fehlgeschlagen"));
  }, [sessionId, hostId]);

  const openFile = async (path: string, at: number | null, initialLoad = false) => {
    if (
      !initialLoad &&
      codeFrame.openContent({
        sessionId,
        ...(hostId ? { hostId } : {}),
        content: { kind: "session", tab: "code", code: { path, line: at } },
      })
    ) {
      return;
    }
    setError("");
    try {
      const f = await api.codeFile(sessionId, path);
      setFile(f);
      setLine(at);
      if (activeRef.current) history.replaceState(null, "", shell.codeHash(sessionId, path, at, hostId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Datei nicht lesbar");
    }
  };

  useEffect(() => {
    if (initial) void openFile(initial.path, initial.line, true);
  }, [initial?.path, initial?.line]);

  const search = async () => {
    if (!query.trim()) return;
    setBusy(true);
    setError("");
    try {
      setResult(await api.codeSearch(sessionId, query.trim(), mode));
      setFile(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Suche fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  };

  if (file) {
    return (
      <FileView
        file={file}
        line={line}
        onLine={(n) => {
          setLine(n);
          if (activeRef.current) history.replaceState(null, "", shell.codeHash(sessionId, file.path, n, hostId));
        }}
        onBack={() => {
          setFile(null);
          if (activeRef.current) history.replaceState(null, "", shell.sessionHash(sessionId, hostId));
        }}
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
