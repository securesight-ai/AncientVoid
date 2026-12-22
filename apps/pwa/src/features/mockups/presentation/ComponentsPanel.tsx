import { useState } from "preact/hooks";
import type { DesignPlan } from "@ancientvoid/contracts";
import { useComponentSearch } from "../application/use-mockups.ts";
import { tMockups } from "../i18n.ts";

export function ComponentsPanel({ project, plan }: { project: string; plan: DesignPlan }) {
  const [text, setText] = useState("");
  const { res, error, busy, search: runSearch } = useComponentSearch(project);
  const search = (e: Event): void => {
    e.preventDefault();
    runSearch(text);
  };
  return (
    <details class="mk-components" data-testid="mk-components">
      <summary>{tMockups("mockups.components")}</summary>
      {plan.components.length > 0 && (
        <p class="mk-hint" data-testid="mk-components-chosen">
          {tMockups("mockups.components_chosen")} {plan.components.map((c) => `${c.source}:${c.name}${c.version ? `@${c.version}` : ""}`).join(", ")}
        </p>
      )}
      <form onSubmit={search} class="mk-components-form">
        <label>
          <span>{tMockups("mockups.components_query")}</span>
          <input type="search" value={text} data-testid="mk-components-q" onInput={(e) => setText((e.currentTarget as HTMLInputElement).value)} />
        </label>
        <button type="submit" class="mk-chip" disabled={busy} data-testid="mk-components-go">
          {tMockups("mockups.components_search")}
        </button>
      </form>
      {error && <p class="mk-floor-warn" role="alert">{tMockups("mockups.components_error", { error })}</p>}
      {res && (
        <>
          {res.sources.filter((s) => !s.ok).map((s) => (
            <p key={s.id} class="mk-hint" data-testid="mk-components-note">
              {s.id}: {s.note ?? ""}
              {s.cachedAt ? ` (${tMockups("mockups.components_cached", { at: new Date(s.cachedAt).toLocaleString() })})` : ""}
            </p>
          ))}
          {res.results.length === 0 ? (
            <p class="mk-hint">{tMockups("mockups.components_none")}</p>
          ) : (
            <ul class="mk-findings">
              {res.results.map((c) => (
                <li key={`${c.ref.source}:${c.ref.name}`} data-testid="mk-component">
                  <strong>{c.ref.source}:{c.ref.name}</strong> {c.framework ? `[${c.framework}] ` : ""}
                  {c.license ?? tMockups("mockups.components_license_unknown")} — {c.title || c.description}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </details>
  );
}
