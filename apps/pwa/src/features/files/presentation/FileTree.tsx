import { useEffect, useRef, useState } from "preact/hooks";
import type { TreeEntry, TreeListing } from "@ancientvoid/contracts";
import { Button } from "../../../shared/ui/index.ts";
import { useFilesFrame } from "../application/frame-context.ts";
import { tFiles } from "../i18n.ts";

const GIT_MARK: Record<NonNullable<TreeEntry["git"]>, string> = { modified: "M", added: "A", deleted: "D", untracked: "U", ignored: "I", conflict: "!" };

/** Tooltip-Text je Statuspunkt-Kategorie (ADR-0089: blocked braucht den Menschen). */
const EPIC_DOT_LABEL: Record<NonNullable<TreeEntry["epic"]>, string> = {
  done: "abgeschlossen",
  code: "Code steht, Abnahme/Exit offen",
  wip: "in Umsetzung",
  open: "offen",
  blocked: "blockiert — braucht Menschen (Entscheid/Abnahme)",
};

/** Kinder eines geöffneten Ordners, seitenweise nachgeladen — nie rekursiv (ADR-0058 §2). */
export function Folder({ hostId, target, path, depth, showIgnored, onOpenFile, activePath }: { hostId: string | null; target: string; path: string; depth: number; showIgnored: boolean; onOpenFile: (path: string) => void; activePath: string | null }) {
  const filesFrame = useFilesFrame();
  const [pages, setPages] = useState<TreeListing[]>([]);
  const child = activePath?.split("/").slice(0, depth + 1).join("/");
  const [open, setOpen] = useState(() => new Set(child && child !== activePath ? [child] : []));
  const selected = useRef<HTMLButtonElement>(null);
  const revealed = useRef(false);
  const [error, setError] = useState("");
  const api = filesFrame.apiFor(hostId);
  const load = (offset: number, fresh: boolean) =>
    api
      .codeTree(target, path, offset, showIgnored)
      .then((l) => {
        setError("");
        setPages((prev) => (fresh ? [l] : [...prev, l]));
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Ordner nicht lesbar"));
  useEffect(() => {
    setPages([]);
    void load(0, true);
  }, [target, path, showIgnored]);
  // Agentenänderungen: gezielte Revalidierung des geöffneten Ordners (ADR-0058 §2), ohne Watch-Abhängigkeit.
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible" && pages.length <= 1) void load(0, true);
    }, 5000);
    return () => clearInterval(timer);
  }, [target, path, showIgnored, pages.length]);
  const last = pages[pages.length - 1];
  const entries = pages.flatMap((p) => p.entries);
  // Nur beim Rücksprung öffnen. Nachladen und Polling dürfen den Fokus nicht zurückholen.
  useEffect(() => {
    if (!child || !last || error || revealed.current) return;
    if (!entries.some((entry) => entry.path === child)) {
      if (last.nextOffset != null) void load(last.nextOffset, false);
      else revealed.current = true;
      return;
    }
    revealed.current = true;
    selected.current?.focus({ preventScroll: true });
    selected.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [child, last]);
  return (
    <ul class="files-tree" role={depth === 0 ? "tree" : "group"}>
      {error && <li class="files-error" role="alert">{error}</li>}
      {entries.map((e) => {
        const isDir = e.kind === "dir" && e.blocked === null;
        const expanded = open.has(e.path);
        return (
          <li key={e.path} role="treeitem" aria-expanded={isDir ? expanded : undefined}>
            <button
              type="button"
              class={`files-row${activePath === e.path ? " active" : ""}${e.blocked ? " blocked" : ""}`}
              style={{ paddingLeft: `${depth * 12 + 6}px` }}
              disabled={e.blocked !== null}
              title={e.blocked ?? e.path}
              ref={activePath === e.path ? selected : undefined}
              aria-current={activePath === e.path ? "true" : undefined}
              data-path={e.path}
              onClick={() => {
                if (isDir) {
                  const next = new Set(open);
                  if (expanded) next.delete(e.path);
                  else next.add(e.path);
                  setOpen(next);
                } else if (e.kind === "file") onOpenFile(e.path);
              }}
            >
              <span class="files-glyph" aria-hidden="true">{isDir ? (expanded ? "▾" : "▸") : e.blocked ? "⛔" : e.symlink ? "↪" : "·"}</span>
              {e.epic && (
                <span
                  class={`epic-dot epic-${e.epic}`}
                  aria-hidden="true"
                  title={`${/^bug-\d/i.test(e.name) ? "Bug" : "Epic"}: ${EPIC_DOT_LABEL[e.epic] ?? e.epic} — ${e.epicStatus ?? ""}`}
                >
                  {e.epic === "blocked" ? "H" : ""}
                </span>
              )}
              <span class="files-name">{e.name}</span>
              {e.blocked && <span class="dim files-why">{e.blocked}</span>}
              {e.git && <span class={`files-git git-${e.git}`} title={e.git}>{GIT_MARK[e.git]}</span>}
            </button>
            {isDir && expanded && <Folder hostId={hostId} target={target} path={e.path} depth={depth + 1} showIgnored={showIgnored} onOpenFile={onOpenFile} activePath={activePath} />}
          </li>
        );
      })}
      {last?.nextOffset != null && (
        <li>
          <Button style={{ marginLeft: `${depth * 12 + 6}px` }} onClick={() => void load(last.nextOffset!, false)}>
            {tFiles("files.further")} {last.total - entries.length} {tFiles("files.load_entries")}
          </Button>
        </li>
      )}
      {pages.length > 0 && entries.length === 0 && !error && <li class="dim" style={{ paddingLeft: `${depth * 12 + 6}px` }}>{tFiles("files.empty")}</li>}
      {depth === 0 && last && !last.filters.ignored && last.filters.ignoredHidden > 0 && (
        <li class="dim">{last.filters.ignoredHidden} {tFiles("files.ignored_hidden")}</li>
      )}
    </ul>
  );
}
