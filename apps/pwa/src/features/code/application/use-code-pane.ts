import { useEffect, useRef, useState } from "preact/hooks";
import { deviceSession } from "../../../shared/session/device.ts";
import { useCodeFrame } from "./frame-context.ts";
import type { CodeFile, CodeSearchResult, CodeTarget } from "./ports.ts";

/** T7.6: Suche, geöffnete Datei und Zeilenanker einer Session; die Adresse folgt nur, solange der Reiter aktiv ist. */
export function useCodePane(sessionId: string, hostId: string | null, initial: CodeTarget | undefined, active: boolean) {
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

  const setLineAt = (n: number) => {
    setLine(n);
    if (file && activeRef.current) history.replaceState(null, "", shell.codeHash(sessionId, file.path, n, hostId));
  };
  const closeFile = () => {
    setFile(null);
    if (activeRef.current) history.replaceState(null, "", shell.sessionHash(sessionId, hostId));
  };
  return { query, setQuery, mode, setMode, result, error, busy, file, line, openFile, search, setLineAt, closeFile };
}
