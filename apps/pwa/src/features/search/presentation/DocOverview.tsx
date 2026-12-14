import { t } from "../../../shared/i18n/index.ts";
import { dirLabel, docName, groupDocs, type ProjectDoc } from "../domain/docs.ts";
import type { DocTarget } from "./SearchResults.tsx";

/** Die Projektdateien sind der Einstieg, solange nichts gesucht ist. Ab einem Ergebnis wäre eine zweite
 * „Dokumente“-Liste unter den Fundstellen nur Rauschen — die Trefferliste ist die Doku-Antwort. */
export function DocOverview({ docs, onView }: { docs: ProjectDoc[] | null; onView: (target: DocTarget) => void }) {
  return (
    <div class="doc-overview">
      <div class="doc-overview-head dim">
        {t("search.head_project_files")} {docs === null ? "…" : `${docs.length}`}
      </div>
    {docs !== null && docs.length === 0 && <div class="ui-empty">{t("search.no_md")}</div>}
      {docs !== null &&
        groupDocs(docs).map((group) => (
          <div key={group.dir} class="doc-group">
            <div class="doc-group-dir mono dim">{dirLabel(group.dir)}</div>
            {group.items.map((doc) => (
              <button key={doc.path} type="button" class="doc-item" onClick={() => onView({ path: doc.path })}>
                <span class="doc-item-name">{doc.title ?? docName(doc)}</span>
                <span class="doc-item-path mono dim">{doc.path}</span>
              </button>
            ))}
          </div>
        ))}
    </div>
  );
}
