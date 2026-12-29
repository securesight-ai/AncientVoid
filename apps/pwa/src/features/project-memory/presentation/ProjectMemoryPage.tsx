import type { ProjectMemoryGap, ProjectMemoryView } from "@ancientvoid/contracts";
import { fmtDateTime } from "../../../shared/i18n/format.ts";
import { Markdown, Switch } from "../../../shared/ui/index.ts";
import { tProjectMemory } from "../i18n.ts";
import { ageText } from "./age.ts";

function gapText(gap: ProjectMemoryGap): string {
  if (gap.kind === "attempt_without_result" || gap.kind === "open_without_attempt") return tProjectMemory(`project-memory.gap_${gap.kind}`, { ref: gap.ref });
  return tProjectMemory(`project-memory.gap_${gap.kind}`);
}

const where = (inRepo: boolean, path: string): string => `${path} · ${tProjectMemory(inRepo ? "project-memory.in_repo" : "project-memory.managed")}`;

/**
 * EPIC-P132 T132.4: die Seite „Projektgedächtnis“ — vier Abschnitte untereinander (kein Reiter), darüber die Lücken. Sie
 * zeigt nur, was in den Lernorten steht; geschrieben wird dort von den Agenten (ADR-0187).
 */
export function ProjectMemoryPage({ view, failed, off, setOff }: { view: ProjectMemoryView; failed: boolean; off: boolean; setOff: (off: boolean) => void }) {
  const { status, experiments, decisions, skills, gaps } = view;
  return (
    <article class="pm-page" data-testid="project-memory-page">
      <header class="pm-head">
        <h2>{tProjectMemory("project-memory.title")}</h2>
        <span class="dim">{tProjectMemory("project-memory.read_at", { at: fmtDateTime(view.readAt) })}</span>
      </header>
      {failed && (
        <div class="reply-error" role="alert">
          {tProjectMemory("project-memory.unreachable")}
        </div>
      )}
      {gaps.length > 0 && (
        <section class="pm-gaps" data-testid="project-memory-gaps">
          <h3>{tProjectMemory("project-memory.gaps")}</h3>
          <ul>
            {gaps.map((gap, i) => (
              <li key={`${gap.kind}:${i}`}>{gapText(gap)}</li>
            ))}
          </ul>
        </section>
      )}
      <section>
        <h3>{tProjectMemory("project-memory.where")}</h3>
        <p class="dim">
          {where(status.inRepo, status.path)}
          {status.at ? ` · ${ageText(status.at)}` : ""}
        </p>
        {status.text ? <Markdown text={status.text} /> : <p class="dim">{tProjectMemory("project-memory.empty")}</p>}
        {status.truncated && <p class="dim">{tProjectMemory("project-memory.truncated")}</p>}
      </section>
      <section>
        <h3>{tProjectMemory("project-memory.tested")}</h3>
        <p class="dim">{where(experiments.inRepo, experiments.path)}</p>
        {experiments.items.length === 0 ? (
          <p class="dim">{tProjectMemory("project-memory.empty")}</p>
        ) : (
          <ul class="pm-list">
            {experiments.items.map((item) => (
              <li key={item.id}>
                <strong>{item.id}</strong> {item.title}
                <span class="dim">
                  {" · "}
                  {item.status} · {tProjectMemory("project-memory.attempts", { checked: item.checked, n: item.attempts })}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section>
        <h3>{tProjectMemory("project-memory.decided")}</h3>
        <p class="dim">{where(decisions.inRepo, decisions.path)}</p>
        {decisions.items.length === 0 ? (
          <p class="dim">{tProjectMemory("project-memory.empty")}</p>
        ) : (
          <ul class="pm-list">
            {decisions.items.map((item) => (
              <li key={item.id}>
                <strong>{item.id}</strong> {item.title}
                {item.status ? <span class="dim"> · {item.status}</span> : null}
              </li>
            ))}
          </ul>
        )}
      </section>
      <section>
        <h3>{tProjectMemory("project-memory.howto")}</h3>
        {skills.names.length === 0 ? <p class="dim">{tProjectMemory("project-memory.skills_none")}</p> : <p>{skills.names.join(" · ")}</p>}
      </section>
      <label class="pm-switch">
        <span>{tProjectMemory("project-memory.show_line")}</span>
        <Switch checked={!off} onChange={(show) => setOff(!show)} label={tProjectMemory("project-memory.show_line")} />
      </label>
    </article>
  );
}
