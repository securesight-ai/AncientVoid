import type { ComposerClient, ComposerShell } from "./application/ports.ts";
import { resetComposerShell, wireComposerShell } from "./application/frame.ts";
import { createComposerHttpClient } from "./infrastructure/api.ts";
import { Composer } from "./presentation/Composer.tsx";
import {
  SkillPicker,
  loadSelectedWorkflow,
  rememberedSkill,
  saveSelectedSkill,
} from "./presentation/SkillOverlay.tsx";
import {
  leseVerlauf,
  verlaufAuffrischen,
  verlaufErweitern,
} from "./application/prompt-history-store.ts";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface ComposerFeatureDeps {
  shell: ComposerShell;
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
}

export function createComposerFeature(deps: ComposerFeatureDeps): ComposerFeature {
  resetComposerShell();
  wireComposerShell(deps.shell, createComposerHttpClient);
  return {
    Composer,
    SkillPicker,
    createHttpClient: createComposerHttpClient,
    loadSelectedWorkflow,
    rememberedSkill,
    saveSelectedSkill,
    leseVerlauf,
    verlaufAuffrischen,
    verlaufErweitern,
  };
}
