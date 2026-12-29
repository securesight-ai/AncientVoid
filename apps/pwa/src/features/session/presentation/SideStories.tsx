import type { SideStatusStory } from "@ancientvoid/contracts";
import { tSession } from "../i18n.ts";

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

/** EPIC-P100 T100.5 / ADR-0157: Nebenläufe mit Art, Name und Zeit; sie stehen im aufgeklappten Kopf. */
export function SideStoryList({ stories }: { stories: readonly SideStatusStory[] }) {
  if (stories.length === 0) return null;
  return (
    <ul class="side-stories" aria-label={tSession("session.side_section")} data-testid="side-stories">
      {stories.map((story) => (
        <li key={`${story.kind}:${story.id}`} class={`side side-${story.kind}`} data-side={story.kind}>
          <span class="side-story-label">
            {story.label}
            {story.unknownKind ? ` (${tSession("session.side_unknown_kind", { kind: story.unknownKind })})` : ""}
          </span>
          <small>{[tSession(KIND[story.kind]), when(story)].filter(Boolean).join(" · ")}</small>
        </li>
      ))}
    </ul>
  );
}
