/**
 * EPIC-P114 T114.9 — Feature `skill-suggestions` (ADR-0146): die Vorschlagskarte je Projekt.
 * Der Hub findet die Folgen (T114.8); hier werden sie gezeigt, abgelehnt und als Auftrag
 * an eine neue Session übergeben. Angelegt wird nur, was der Mensch abschickt.
 */
import { h, type ComponentChildren, type VNode } from "preact";
import type { SkillSuggestionsFrame } from "./application/frame.ts";
import { SkillSuggestionsFrameContext } from "./application/frame-context.ts";
import type { ShownStore, SkillSuggestionsClient, SkillSuggestionsShell } from "./application/ports.ts";
import { SkillSuggestionCard } from "./presentation/SkillSuggestionCard.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface SkillSuggestionsFeatureDeps {
  api: SkillSuggestionsClient;
  shell: SkillSuggestionsShell;
  shown: ShownStore;
}

export interface SkillSuggestionsFeature {
  SkillSuggestionCard: typeof SkillSuggestionCard;
  /** Setzt den Frame dieser App-Instanz für alle Komponenten des Moduls darunter. */
  Provider: (props: { children?: ComponentChildren }) => VNode;
  frame: SkillSuggestionsFrame;
}

export function createSkillSuggestionsFeature(deps: SkillSuggestionsFeatureDeps): SkillSuggestionsFeature {
  const frame: SkillSuggestionsFrame = { api: deps.api, shell: deps.shell, shown: deps.shown };
  const Provider = ({ children }: { children?: ComponentChildren }) => h(SkillSuggestionsFrameContext.Provider, { value: frame }, children) as VNode;
  return { SkillSuggestionCard, Provider, frame };
}
