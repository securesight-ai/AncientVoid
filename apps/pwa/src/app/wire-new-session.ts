/**
 * P112 T112.92 — Verdrahtung des Neue-Session-Formulars (aus wire-frame ausgegliedert).
 */
import { EvoStart } from "../features/session/presentation/EvoStart.tsx";
import { createSessionHttpClient } from "../features/session/infrastructure/api.ts";
import { h } from "preact";
import { createNewSessionFeature } from "../features/new-session/index.ts";
import { createNewSessionHttpClient } from "../features/new-session/infrastructure/api.ts";
import { createNewSessionDrafts } from "../features/new-session/infrastructure/prefill.ts";
import type { NewSessionHubStatus, NewSessionKit } from "../features/new-session/application/ports.ts";
import { loopsFeature } from "./wire-loops.ts";
import { consumeSources, sourcesBlock, sourcesOf } from "./sources.ts";
import { mitAuftrag } from "../features/netz/domain/netz-model.ts";
import { analyseKopf } from "../features/netz/presentation/netz-texte.ts";
import { pageHash, sessionHash } from "./route.ts";
import { takeShareInbox } from "./share-inbox.ts";
import { appHttp } from "../shared/session/http.ts";

/** Stellt Teilbäumen den API-Kontext des gewählten Hosts bereit — liest seit T112.67 (Composer-Kit)
 *  unter dem Formular niemand mehr; der frühere Provider lieferte das alte HubApi (shared/api-context),
 *  das mit T112.104 weg ist. Die Formularkinder holen ihre HTTP über `frame.api.forHost`. */
function HostScope({ children }: Parameters<NewSessionKit["HostScope"]>[0]) {
  return children;
}

/** „Fehler analysieren“ aus dem Netz-Cockpit: vorbefülltes „Neue Session“, der Start bleibt ein Klick. */
export function openAnalysis(auftrag: string): void {
  const drafts = createNewSessionDrafts();
  drafts.writePrompt(mitAuftrag(drafts.readPrompt(), auftrag, analyseKopf()));
  location.hash = pageHash("new");
}

/** Einmal aus wirePwaFrame. */
export function wireNewSessionFeature(opts: {
  getHubStatus: () => NewSessionHubStatus;
  takeHandOver: NonNullable<Parameters<typeof createNewSessionFeature>[0]["intake"]>["takeHandOver"];
  subscribeHubStatus: (fn: () => void) => () => void;
  composer: Pick<NewSessionKit, "Composer" | "SkillPicker" | "createHttpClient" | "loadSelectedWorkflow" | "rememberedSkill">;
}): ReturnType<typeof createNewSessionFeature> {
  return createNewSessionFeature({
    api: createNewSessionHttpClient(appHttp),
    drafts: createNewSessionDrafts(),
    intake: {
      takeHandOver: opts.takeHandOver,
      takeShareInbox,
      sourcesOf,
      consumeSources,
      sourcesBlock,
    },
    kit: {
      ...opts.composer,
      HostScope,
      EvoStart: ({ hostId, model }) => h(EvoStart, { model, api: createSessionHttpClient(appHttp, hostId) }),
      LoopPicker: (props) => h(loopsFeature.LoopPicker, props),
      applyLoopSpec: loopsFeature.applyLoopSpec,
      isOnboarding: loopsFeature.isOnboarding,
      loopBlocker: loopsFeature.loopBlocker,
    },
    shell: {
      getHubStatus: opts.getHubStatus,
      subscribeHubStatus: opts.subscribeHubStatus,
      dashboardHash: () => pageHash("dashboard"),
      sessionHash,
    },
  });
}
