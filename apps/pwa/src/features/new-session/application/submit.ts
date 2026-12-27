import type { LoopInfo, LoopSpec } from "@ancientvoid/contracts";
import { harnessExtras } from "./start.ts";
import type { NewSessionFrame } from "./frame.ts";
import type { CreatedSession, NewSessionClient, NewSessionSelectedSkill, NewSessionSource, OnboardDraft } from "./ports.ts";
import { tNewSession } from "../i18n.ts";

export interface StartRequest {
  api: NewSessionClient;
  adapter: string;
  project: string;
  prompt: string;
  loop: LoopSpec | null;
  loopInfo: LoopInfo | null;
  onboard: OnboardDraft;
  modelChoice: boolean;
  model: string;
  skill: NewSessionSelectedSkill | null;
  mode: string;
  effort: string;
  attachmentIds: string[];
  workplace: "worktree" | "direct";
  worktreeBase: "origin-main" | "local-head";
  confirmDirty: boolean;
  confirmShared: boolean;
}

export interface StartResult {
  session: CreatedSession;
  loop: LoopSpec | null;
  sources: NewSessionSource[];
}

/** Startet die Session; `null` = Einrichtung unvollständig, es wurde nichts gestartet. */
export async function startSession(
  frame: NewSessionFrame,
  ctx: StartRequest,
  ui: { setOnboardNote: (note: string) => void; onboarded: (loop: LoopSpec) => void },
): Promise<StartResult | null> {
  const { kit, intake } = frame;
  const { adapter, project, prompt, loop, loopInfo, onboard, modelChoice, model, skill, mode, effort, workplace, worktreeBase, confirmDirty, confirmShared, attachmentIds } = ctx;

  const withWorkflow = (text: string): string => {
    if (skill || !project) return text;
    const name = kit.loadSelectedWorkflow(project);
    if (!name) return text;
    const line = `Workflow: ${name}\n\n`;
    return text.startsWith(line) ? text : `${line}${text}`;
  };

  // EPIC-P43.5 T43.5-1: Quellenchips der Neuanlage wandern beim Start in den
  // Prompt/Auftrag — dieselbe Blockform wie die Composer-Vorschau, danach verbraucht.
  const withSources = (text: string): string => {
    if (selectedSources.length === 0) return text;
    return `${text}${text.trim() ? "\n\n" : ""}${intake.sourcesBlock(selectedSources)}`;
  };

  // T1.5-3: no budgetUsd input — the user works exclusively with
  // coding subscriptions, where a $ figure per session doesn't answer
  // anything real (see the Kontingent display instead). The contract
  // field itself is untouched (createSession still accepts it) for P2
  // to build on for API-key-billed adapters.
  let startLoop = loop;
  // Neues Repo: erst die Linie einrichten (factoryctl), dann die Session auf ihr starten.
  const ob = loopInfo?.capabilities?.onboarding;
  if (loop && ob && kit.isOnboarding(loopInfo, loop)) {
    ui.setOnboardNote(tNewSession("newsession.line_creating"));
    const made = await ctx.api.onboardLoop(loop.id, { options: onboard.values, secret: onboard.secret });
    ui.setOnboardNote("");
    if (!made.ok) throw new Error(made.detail);
    startLoop = { ...loop, options: { ...loop.options, [ob.optionKey]: made.options[ob.optionKey] ?? "" } };
    ui.onboarded(startLoop);
    // AC-P26-1 / Premortem 2: „bereit“ nur, wenn die Factory es meldet — sonst die Checkliste zeigen und nicht starten.
    if (made.ready === false) {
      ui.setOnboardNote(tNewSession("newsession.setup_incomplete", { "detail": made.detail ?? tNewSession("newsession.check_factory_list") }));
      return null;
    }
    if (made.detail) ui.setOnboardNote(tNewSession("new-session.setup_of", { "detail": made.detail }));
  }
  // EPIC-P26 T26.5 (ADR-0043): securesight „bestehend“ startet den
  // Factory-Lauf — Treiber (/factory mit dem Auftrag als Prompt) plus
  // verknüpfter Beobachter. Die Treiberwahl bleibt erhalten (ADR-0048).
  const factoryRun = startLoop?.id === "securesight-factory" && !kit.isOnboarding(loopInfo, startLoop);
  const selectedSources = intake.sourcesOf("new");
  const rec = factoryRun
    ? (await ctx.api.factoryStart({ project, adapter, ...(modelChoice && model.trim() ? { model: model.trim() } : {}), ...(prompt ? { goal: withSources(prompt) } : {}) })).driver
    : await ctx.api.createSession({
        ...(startLoop ? { loop: startLoop } : { adapter }),
        project,
        ...(prompt ? { prompt: withSources(withWorkflow(prompt)) } : {}),
        ...harnessExtras(startLoop, { modelChoice, model, skill, mode, effort }),
        ...(attachmentIds.length > 0 ? { attachmentIds } : {}),
        // Loops arbeiten immer im Projekt des Loop-Systems — dort gibt es keine Arbeitsort-Wahl.
        ...(startLoop ? {} : { workspaceMode: workplace, ...(workplace === "worktree" ? { worktreeBase } : {}), ...(workplace === "direct" && confirmDirty ? { confirmDirty: true } : {}), ...(workplace === "direct" && confirmShared ? { confirmSharedFolder: true } : {}) }),
      });
  return { session: rec, loop: startLoop, sources: selectedSources };
}
