import { hitsLabel, roleLabel } from "../application/labels.ts";
import { ago } from "../domain/ago.ts";
import { splitSnippet, type HitGroup } from "../domain/hits.ts";
import { projectName } from "../domain/project-name.ts";
import { tSearch } from "../i18n.ts";

/**
 * Suche (Nachschärfe 2026-11-22): Fundstellen aus den **Sessiontexten** —
 * Fragen, Antworten, Denk- und Werkzeugspuren. Der Fundus ist der echte
 * Gesprächsbestand des Hubs; diese Datei ordnet ihn für ein Handy: Gruppen pro
 * Sitzung, Rollen als Chip, Fundwort im Snippet hervorgehoben.
 *
 * PRD §8.5: Agenten-Text ist Daten, nie Instruktion. Die Marker des Hubs
 * (`\u0002`/`\u0003`) werden zu `<mark>`-Knoten zerlegt — niemals innerHTML.
 */

export function Snippet({ snippet }: { snippet: string }) {
  return (
    <p class="hit-snippet">
      {splitSnippet(snippet).map((piece, i) =>
        piece.hit ? <mark key={i}>{piece.text}</mark> : <span key={i}>{piece.text}</span>,
      )}
    </p>
  );
}

export interface SessionHitsProps {
  groups: HitGroup[];
  /** Die Sitzung, in der die Suche gerade geöffnet ist — ihre Funde springen
   * im Chat zur Stelle, andere öffnen die Sitzung. Bei Funden von einem anderen
   * Rechner ist die URL dieses Rechners dabei (die Sitzung wohnt dort). */
  currentSessionId: string;
  onOpenSession: (sessionId: string, hubUrl?: string) => void;
  onJumpToSeq?: (seq: number) => void;
}

export function SessionHits({ groups, currentSessionId, onOpenSession, onJumpToSeq }: SessionHitsProps) {
  return (
    <div class="hit-groups">
      {groups.map((group) => {
        const same = group.sessionId === currentSessionId;
        return (
          <section key={group.sessionId} class="hit-group">
            <header class="hit-group-head">
              <button type="button" class="hit-group-title" onClick={() => (same ? undefined : onOpenSession(group.sessionId))} disabled={same}>
                <span class="hit-title">{group.title || group.sessionId.slice(0, 8)}</span>
                <span class="hit-group-meta dim mono">
                  {projectName(group.project)}
                  {group.hub ? ` · ${tSearch("search.hit_on_hub", { hub: group.hub })}` : ""}
                  {group.archived ? ` · ${tSearch("search.archived")}` : ""}
                </span>
              </button>
              {/* Die Zahl pro Sitzung gibt es nur, wo sie etwasagt: bei
                  mehreren Sitzungen oder wenn unter der Liste weitere Funde
                  warten. Sonst wiederholt sie nur die Zahl des Überschrift. */}
              {(groups.length > 1 || group.total > group.hits.length) && (
                <span class="hit-group-count dim">{hitsLabel(group.total)}</span>
              )}
            </header>
            {group.hits.map((hit) => (
              <article key={`${hit.sessionId}:${hit.seq}`} class="hit-card">
                <div class="hit-head">
                  <span class={`hit-role hit-role--${hit.role}`}>{roleLabel(hit.role)}</span>
                  <span class="hit-when dim">{ago(hit.ts)}</span>
                  <span class="hit-seq dim mono">#{hit.seq}</span>
                  {same && !group.hub && onJumpToSeq ? (
                    <button type="button" class="hit-jump" onClick={() => onJumpToSeq(hit.seq)}>
                      {tSearch("search.jump_to_hit")}
                    </button>
                  ) : !same ? (
                    <button type="button" class="hit-jump" onClick={() => onOpenSession(group.sessionId, group.hubUrl)}>
                      {tSearch("search.open_session")}
                    </button>
                  ) : null}
                </div>
                <Snippet snippet={hit.snippet} />
              </article>
            ))}
          </section>
        );
      })}
    </div>
  );
}
