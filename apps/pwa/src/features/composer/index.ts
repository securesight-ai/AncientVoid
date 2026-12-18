import type { ComposerClient, ComposerShell } from "./application/ports.ts";
import { resetComposerShell, wireComposerShell } from "./application/frame.ts";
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
}

export function createComposerFeature(deps: ComposerFeatureDeps): ComposerFeature {
  resetComposerShell();
  wireComposerShell(deps.shell, () => createComposerHttpClient(deps.http), {
    leseVerlauf,
    verlaufAuffrischen: (sessionId, ereignisse) => verlaufAuffrischen(sessionId, ereignisse as never),
    verlaufErweitern,
    loadSelectedWorkflow,
    rememberedSkill,
    saveSelectedSkill,
    saveSelectedWorkflow,
  });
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
  };
}
