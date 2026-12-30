import type { ComponentChildren, VNode } from "preact";
import { h } from "preact";
import type { ComposerClient, ComposerShell } from "./application/ports.ts";
import type { ComposerFrame } from "./application/frame.ts";
import { ComposerFrameContext } from "./application/frame-context.ts";
import type { Http } from "../../shared/session/http.ts";
import { createComposerHttpClient } from "./infrastructure/api.ts";
import {
  leseVerlauf,
  verlaufAuffrischen,
  verlaufErweitern,
} from "./infrastructure/prompt-history-store.ts";
import {
  loadSelectedWorkflow,
  rememberedSkill,
  saveSelectedSkill,
  saveSelectedWorkflow,
} from "./infrastructure/skill-store.ts";
import { Composer } from "./presentation/Composer.tsx";
import { SkillPicker } from "./presentation/SkillOverlay.tsx";

// Die eigenen Eingaben: was der App-Rahmen in andere Flächen reicht (Ring je Unterhaltung,
// Blättern darin, Rückgängig in Bewegungen). Ein Feature holt sie sich nicht selbst.
export { leseVerlauf, verlaufErweitern } from "./infrastructure/prompt-history-store.ts";
export { pfeilErlaubt, verlaufBlättern, verlaufKurz } from "./domain/prompt-history.ts";
export { useEntwurfRückgängig } from "./application/use-entwurf-rueckgaengig.ts";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface ComposerFeatureDeps {
  shell: ComposerShell;
  http: Http;
}

export interface ComposerFeature {
  Composer: typeof Composer;
  SkillPicker: typeof SkillPicker;
  createHttpClient: () => ComposerClient;
  loadSelectedWorkflow: typeof loadSelectedWorkflow;
  rememberedSkill: typeof rememberedSkill;
  saveSelectedSkill: typeof saveSelectedSkill;
  leseVerlauf: typeof leseVerlauf;
  verlaufAuffrischen: typeof verlaufAuffrischen;
  verlaufErweitern: typeof verlaufErweitern;
  /** Setzt den Frame dieser App-Instanz für alle Komponenten des Moduls darunter. */
  Provider: (props: { children?: ComponentChildren }) => VNode;
  frame: ComposerFrame;
}

export function createComposerFeature(deps: ComposerFeatureDeps): ComposerFeature {
  const frame: ComposerFrame = {
    shell: deps.shell,
    createClient: () => createComposerHttpClient(deps.http),
    stores: {
      leseVerlauf,
      verlaufAuffrischen,
      verlaufErweitern,
      loadSelectedWorkflow,
      rememberedSkill,
      saveSelectedSkill,
      saveSelectedWorkflow,
    },
  };
  const Provider = ({ children }: { children?: ComponentChildren }) => h(ComposerFrameContext.Provider, { value: frame }, children) as VNode;
  return {
    Composer,
    SkillPicker,
    createHttpClient: () => createComposerHttpClient(deps.http),
    loadSelectedWorkflow,
    rememberedSkill,
    saveSelectedSkill,
    leseVerlauf,
    verlaufAuffrischen,
    verlaufErweitern,
    Provider,
    frame,
  };
}
