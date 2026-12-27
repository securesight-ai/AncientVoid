import type { SideStatusOrigin, SideStatusStory } from "@ancientvoid/contracts";

/** Kopie aus overview/domain/side-runs.ts (EPIC-P123 T123.7): Features importieren einander nicht. */
export function originOf(stories: readonly Pick<SideStatusStory, "origin">[]): SideStatusOrigin | "mixed" {
  const agent = stories.some((s) => s.origin === "agent");
  const harness = stories.some((s) => s.origin !== "agent");
  return agent && harness ? "mixed" : agent ? "agent" : "harness";
}
