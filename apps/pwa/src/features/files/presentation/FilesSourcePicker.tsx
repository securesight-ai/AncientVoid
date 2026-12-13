import { useMemo, useState } from "preact/hooks";
import { Chip } from "../../../shared/ui/index.ts";
import { t } from "../../../shared/i18n/index.ts";
import { tFiles } from "../i18n.ts";
import {
  collectSourceRoots,
  filterSourceRoots,
  sourceRootKey,
  type FocusedSource,
  type SessionSource,
  type SourceKindFilter,
  type SourceRoot,
} from "../domain/source-filter.ts";

export function useFileSources(
  sessions: SessionSource[],
  focused: FocusedSource | null,
  projects: { name: string; path: string; hostId?: string; hostLabel?: string }[],
  hostOf: (id?: string | null) => string | undefined,
) {
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<SourceKindFilter>("all");
  const allRoots = useMemo(
    () =>
      collectSourceRoots(
        sessions,
        focused,
        projects,
        {
          session: tFiles("files.session_prefix"),
          project: tFiles("files.project_prefix"),
          other: tFiles("files.other_machine"),
        },
        hostOf,
      ),
    [sessions, focused?.id, focused?.hostId, focused?.label, projects],
  );
  const roots = useMemo(() => filterSourceRoots(allRoots, query, kind), [allRoots, query, kind]);
  return { allRoots, roots, query, kind, setQuery, setKind };
}

export function FilesSourceSelect({
  selectedKey,
  selected,
  allRoots,
  roots,
  onSelect,
}: {
  selectedKey: string;
  selected: SourceRoot | null;
  allRoots: SourceRoot[];
  roots: SourceRoot[];
  onSelect: (root: SourceRoot | null) => void;
}) {
  return (
    <select
      aria-label={t("files.file_source")}
      value={selectedKey}
      onChange={(e) => {
        const value = (e.target as HTMLSelectElement).value;
        onSelect(allRoots.find((r) => sourceRootKey(r) === value) ?? roots.find((r) => sourceRootKey(r) === value) ?? null);
      }}
    >
      {!selected && <option value="">{t("files.choose_source")}</option>}
      {selected && !roots.some((r) => sourceRootKey(r) === selectedKey) && (
        <option value={selectedKey}>{selected.label}</option>
      )}
      {roots.map((r) => (
        <option key={sourceRootKey(r)} value={sourceRootKey(r)}>
          {r.label}
        </option>
      ))}
    </select>
  );
}

export function FilesSourceFilter({
  query,
  kind,
  onQuery,
  onKind,
}: {
  query: string;
  kind: SourceKindFilter;
  onQuery: (q: string) => void;
  onKind: (k: SourceKindFilter) => void;
}) {
  return (
    <div class="files-source-filter">
      <input
        type="search"
        value={query}
        placeholder={tFiles("files.filter_sources_placeholder")}
        aria-label={tFiles("files.filter_sources")}
        data-testid="files-source-filter"
        onInput={(e) => onQuery((e.target as HTMLInputElement).value)}
      />
      <div class="files-source-kinds" role="group" aria-label={tFiles("files.source_kinds")}>
        {(["all", "sessions", "projects"] as const).map((k) => (
          <Chip key={k} active={kind === k} onClick={() => onKind(k)}>
            {k === "all"
              ? tFiles("files.source_all")
              : k === "sessions"
                ? tFiles("files.source_sessions")
                : tFiles("files.source_projects")}
          </Chip>
        ))}
      </div>
    </div>
  );
}
