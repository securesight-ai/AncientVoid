/**
 * P112 T112.92 — Verdrahtung des Neue-Session-Formulars (aus wire-frame ausgegliedert).
 */
import { h } from "preact";
import { useMemo } from "preact/hooks";
import { createNewSessionFeature } from "../features/new-session/index.ts";
import { createNewSessionHttpClient } from "../features/new-session/infrastructure/api.ts";
import { createNewSessionDrafts } from "../features/new-session/infrastructure/prefill.ts";
import type { NewSessionHubStatus, NewSessionKit } from "../features/new-session/application/ports.ts";
import { LoopPicker } from "../features/loops/LoopPicker.tsx";
import { applyLoopSpec, isOnboarding, loopBlocker } from "../features/loops/loop-form.ts";
// Nicht-allowlisted shared über session-deps (bestehende Baseline-Kanten, wie wire-commands).
import { ApiContext, consumeSources, hostApi, sourcesBlock, sourcesOf, takeHandOver } from "../features/session/session-deps.ts";
import { pageHash, sessionHash } from "./route.ts";
import { takeShareInbox } from "./share-inbox.ts";

/** Loop-Wahl gegen den gewählten Host; der Client bleibt je Host derselbe (Effekt-Abhängigkeit). */
function HostLoopPicker({ hostId, ...props }: Record<string, unknown>) {
  const api = useMemo(() => hostApi(hostId as string | null), [hostId]);
  return h(LoopPicker, { ...props, api } as never);
}

function HostScope({ hostId, children }: Parameters<NewSessionKit["HostScope"]>[0]) {
  const api = useMemo(() => hostApi(hostId), [hostId]);
  return h(ApiContext.Provider, { value: api }, children);
}

/** Einmal aus wirePwaFrame. */
export function wireNewSessionFeature(opts: {
  getHubStatus: () => NewSessionHubStatus;
  subscribeHubStatus: (fn: () => void) => () => void;
  composer: Pick<NewSessionKit, "Composer" | "SkillPicker" | "createHttpClient" | "loadSelectedWorkflow" | "rememberedSkill">;
}): ReturnType<typeof createNewSessionFeature> {
  return createNewSessionFeature({
    api: createNewSessionHttpClient(),
    drafts: createNewSessionDrafts(),
    intake: {
      takeHandOver,
      takeShareInbox,
      sourcesOf,
      consumeSources: (target, submitted) => consumeSources(target, submitted as Parameters<typeof consumeSources>[1]),
      sourcesBlock: (sources) => sourcesBlock(sources as Parameters<typeof sourcesBlock>[0]),
    },
    kit: {
      ...opts.composer,
      HostScope,
      LoopPicker: (props) => h(HostLoopPicker, props),
      applyLoopSpec: (current, next) => applyLoopSpec(current, next as Parameters<typeof applyLoopSpec>[1]),
      isOnboarding,
      loopBlocker,
    },
    shell: {
      getHubStatus: opts.getHubStatus,
      subscribeHubStatus: opts.subscribeHubStatus,
      dashboardHash: () => pageHash("dashboard"),
      sessionHash,
    },
  });
}
