import { useState } from "preact/hooks";
import { Sheet } from "../../../shared/ui/index.ts";
import { useProjectMemory } from "../application/use-project-memory.ts";
import { tProjectMemory } from "../i18n.ts";
import { ageText } from "./age.ts";
import { ProjectMemoryPage } from "./ProjectMemoryPage.tsx";

/**
 * EPIC-P132 T132.5: eine Zeile auf der Projektkarte — Entscheidungen, geprüfte Ergebnisse, Alter des Stands. Sie erscheint nur,
 * wenn seit dem letzten Hinschauen etwas Neues dazukam, und öffnet die Seite. Nichts Neues oder ausgeschaltet: nichts, auch
 * kein Platzhalter (AC-P132-6).
 */
export function ProjectMemoryLine({ project }: { project: string }) {
  const { view, failed, facts, off, markSeen, setOff } = useProjectMemory(project);
  const [open, setOpen] = useState(false);
  if (!view || (!facts && !open)) return null;
  return (
    <>
      {facts && (
        <button
          type="button"
          class="pm-line"
          data-testid="project-memory-line"
          aria-label={tProjectMemory("project-memory.open")}
          onClick={() => {
            markSeen();
            setOpen(true);
          }}
        >
          <i class={facts.stale ? "pm-dot pm-dot--stale" : "pm-dot"} aria-hidden="true" />
          <strong>{facts.decisions === 1 ? tProjectMemory("project-memory.decisions_one") : tProjectMemory("project-memory.decisions", { n: facts.decisions })}</strong>
          <span class="dim">
            {" · "}
            {tProjectMemory("project-memory.checked", { n: facts.checked })}
            {" · "}
            {facts.statusAt ? tProjectMemory("project-memory.status_age", { age: ageText(facts.statusAt) }) : tProjectMemory("project-memory.status_none")}
          </span>
        </button>
      )}
      <Sheet open={open} onClose={() => setOpen(false)} label={tProjectMemory("project-memory.title")} testid="project-memory" class="pm-sheet">
        <ProjectMemoryPage view={view} failed={failed} off={off} setOff={setOff} />
      </Sheet>
    </>
  );
}
