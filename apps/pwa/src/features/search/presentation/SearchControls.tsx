import { Button, Chip, Segmented } from "../../../shared/ui/index.ts";
import { roleLabel } from "../application/labels.ts";
import { MIN_QUERY, type useSearch } from "../application/use-search.ts";
import { ROLE_ORDER } from "../domain/hits.ts";
import { tSearch } from "../i18n.ts";

export function SearchControls({ search }: { search: ReturnType<typeof useSearch> }) {
  const { query, scope, roles, sessionsHereOnly, docsEverywhere, crossHub, searching, res, facetCount, submit, type, changeScope, changeRole, changeHereOnly, changeDocsEverywhere, changeCrossHub } = search;
  return (
    <>
      <form
        class="search-form"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <input
          class="search-input"
          type="search"
          inputmode="search"
          autocomplete="off"
          aria-label={tSearch("search.query_all")}
          placeholder={tSearch("search.query_all")}
          value={query}
          onInput={(e) => type((e.target as HTMLInputElement).value)}
        />
        <Button type="submit" aria-busy={searching} disabled={query.trim().length < MIN_QUERY || searching} variant="primary" class={searching ? "busy" : undefined}>
          {searching ? "…" : tSearch("search.go")}
        </Button>
      </form>

      <div class="search-controls">
        <Segmented
          value={scope}
          label={tSearch("search.query_all")}
          options={[
            { value: "all", label: tSearch("search.scope_all") },
            { value: "sessions", label: tSearch("search.scope_sessions") },
            { value: "docs", label: tSearch("search.scope_docs") },
          ]}
          onChange={changeScope}
        />
        {scope !== "docs" && (
          <div class="search-roles" role="group" aria-label={tSearch("search.head_sessions")}>
            {ROLE_ORDER.map((role) => (
              <Chip key={role} active={roles.includes(role)} onClick={() => changeRole(role)}>
                {roleLabel(role)}
                {facetCount(role) > 0 ? <span class="hit-facet">{facetCount(role)}</span> : null}
              </Chip>
            ))}
          </div>
        )}
        <label class="search-here">
          <input type="checkbox" checked={sessionsHereOnly} onChange={(e) => changeHereOnly((e.target as HTMLInputElement).checked)} />
          {tSearch("search.only_this_project")}
        </label>
        {scope !== "sessions" && (
          <label class="search-here">
            <input type="checkbox" checked={docsEverywhere} onChange={(e) => changeDocsEverywhere((e.target as HTMLInputElement).checked)} />
            {tSearch("search.docs_all_projects")}
          </label>
        )}
        <label class="search-here" hidden={!!res && (res.peers ?? 0) === 0 && !crossHub}>
          <input type="checkbox" checked={crossHub} onChange={(e) => changeCrossHub((e.target as HTMLInputElement).checked)} />
          {tSearch("search.hubs_all")}
        </label>
      </div>
    </>
  );
}
