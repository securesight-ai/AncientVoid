import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { FileMeta } from "@ancientvoid/contracts";
import type { FilesApi } from "./ports.ts";
import { createHighlighter } from "./highlight.ts";
import { findInFile, locateLine, readFailure, useSourcePage } from "./use-source-pages.ts";

export interface Jump {
  line: number;
  column?: number;
  length?: number;
  nonce: number;
}

export type Focus = { line: number; column?: number; length?: number };

/**
 * EPIC-P46 T46.7: Abschnitt-Navigation einer Textdatei: Seite, Zeilen, Syntaxfarben, Sprung auf Zeile,
 * Suche über die ganze Datei und der Weg zurück (`trail`). Die Anzeige zeichnet nur.
 */
export function useSourceView({ api, target, meta, onStale, jump }: { api: FilesApi; target: string; meta: FileMeta; onStale: () => void; jump: Jump | null }) {
  const [trail, setTrail] = useState<number[]>([]);
  const [at, setAt] = useState(meta.bomBytes);
  const [colored, setColored] = useState<string[] | null>(null);
  const [focus, setFocus] = useState<Focus | null>(null);
  const [findNote, setFindNote] = useState("");
  const highlight = useMemo(createHighlighter, []);
  const lastFind = useRef<{ line: number } | null>(null);

  const fail = (err: unknown) => readFailure(err, onStale);
  const { page, error, offlineNote } = useSourcePage(api, target, meta, at, onStale);

  const lines = useMemo(() => {
    if (!page) return [];
    const parts = page.text.split("\n");
    if (parts.length > 1 && parts[parts.length - 1] === "") parts.pop();
    return parts.map((l) => l.replace(/\r$/, ""));
  }, [page]);

  useEffect(() => {
    setColored(null);
    if (!page) return;
    let alive = true;
    highlight(page.text, meta.language).then((l) => alive && setColored(l));
    return () => {
      alive = false;
    };
  }, [page, meta.language]);

  const jumpTo = async (line: number, extra: { column?: number; length?: number } = {}) => {
    setFindNote("");
    try {
      const res = await locateLine(api, target, meta, line);
      setTrail((t) => [...t, at]);
      setAt(res.offset);
      setFocus({ line: res.line, ...extra });
    } catch (err) {
      setFindNote(fail(err));
    }
  };

  // Sprung aus dem Diagnose-Panel: Zeile liegt evtl. im geladenen Abschnitt, sonst nachladen.
  useEffect(() => {
    if (!jump) return;
    const inPage = page?.startLine != null && jump.line >= page.startLine && jump.line < page.startLine + lines.length;
    if (inPage) setFocus({ line: jump.line, ...(jump.column ? { column: jump.column } : {}), ...(jump.length ? { length: jump.length } : {}) });
    else void jumpTo(jump.line, { ...(jump.column ? { column: jump.column } : {}), ...(jump.length ? { length: jump.length } : {}) });
  }, [jump?.nonce]);

  const find = async (query: string, caseSensitive: boolean, from: "start" | "next") => {
    if (!query) return;
    setFindNote("sucht …");
    try {
      let startByte = meta.bomBytes;
      if (from === "next" && lastFind.current) {
        const nl = await locateLine(api, target, meta, lastFind.current.line + 1).catch(() => null);
        if (!nl) {
          setFindNote("Kein weiterer Treffer (Dateiende).");
          lastFind.current = null;
          return;
        }
        startByte = nl.offset;
      }
      const res = await findInFile(api, target, meta, query, startByte, caseSensitive);
      if (!res.found) {
        setFindNote(`Kein ${from === "next" ? "weiterer " : ""}Treffer in der ganzen Datei.`);
        lastFind.current = null;
        return;
      }
      lastFind.current = { line: res.line! };
      setFindNote(`Treffer in Zeile ${res.line}, Spalte ${res.column} (ein Treffer je Zeile angesteuert).`);
      setTrail((t) => [...t, at]);
      setAt(res.lineOffset!);
      setFocus({ line: res.line!, column: res.column!, length: res.length! });
    } catch (err) {
      setFindNote(fail(err));
    }
  };

  /** Zum vorigen Abschnitt zurück. */
  const prev = () => {
    const last = trail[trail.length - 1]!;
    setTrail(trail.slice(0, -1));
    setAt(last);
    setFocus(null);
  };
  /** Zu einem Byte-Offset springen; der aktuelle Abschnitt wandert auf den Rückweg. */
  const goToOffset = (offset: number) => {
    setTrail([...trail, at]);
    setAt(offset);
    setFocus(null);
  };

  return {
    page,
    error,
    offlineNote,
    lines,
    colored,
    focus,
    findNote,
    trail,
    jumpTo,
    find,
    hasFind: () => lastFind.current !== null,
    resetFind: () => {
      lastFind.current = null;
    },
    prev,
    goToOffset,
  };
}
