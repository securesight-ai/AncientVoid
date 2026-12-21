import type { SideStatus, SideStatusStory } from "@ancientvoid/contracts";
import { tSession } from "../i18n.ts";
import { useViewModel } from "./use-view-model.ts";

/**
 * EPIC-P100 T100.5 / ADR-0157: einklappbare Sektion „Nebenläufe“. Eine einzelne Story bleibt inline (offen),
 * ab zwei ist die Sektion zugeklappt (PM100-3); ohne Story wird nichts gezeichnet.
 */
const KIND = { background: "session.side_background", subagents: "session.side_subagents", cron: "session.side_cron" } as const;

const clock = (iso: string): string => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString([], { dateStyle: "short", timeStyle: "short" });
};

function when(story: SideStatusStory): string {
  if (story.running) return tSession("session.side_running");
  if (story.next) return tSession("session.side_next", { when: clock(story.next) });
  if (story.since) return tSession("session.side_since", { when: clock(story.since) });
  return "";
}

function SideStories({ side }: { side: SideStatus | undefined }) {
  if (!side || side.stories.length === 0) return null;
  return (
    <details class="side-stories" open={side.stories.length === 1} data-testid="side-stories">
      <summary>
        {tSession("session.side_section")} ({side.stories.length})
      </summary>
      <ul>
        {side.stories.map((story) => (
          <li key={`${story.kind}:${story.id}`} class={`side side-${story.kind}`} data-side={story.kind}>
            <span class="side-mark" aria-hidden="true" />
            <span class="side-story-kind">{tSession(KIND[story.kind])}</span>
            <span class="side-story-label">
              {story.label}
              {story.unknownKind ? ` (${tSession("session.side_unknown_kind", { kind: story.unknownKind })})` : ""}
            </span>
            <span class="side-story-when dim">{when(story)}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}

/** Eigene Zeile unter dem Kopf (nicht im Kopf: dort überdeckt sie auf dem Handy „Steuern“ und „⋮“). */
export function SessionSideStories() {
  const { record } = useViewModel();
  return <SideStories side={record?.sideStatus} />;
}
