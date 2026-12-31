import type { ChatEngine, ChatEnginesView } from "@ancientvoid/contracts";

/** ADR-0199: Was ein Wechsel des lokalen Modells für die Menschen an diesem Hub bedeutet — ohne Oberfläche prüfbar. */
interface WorkingLike {
  id: string;
  adapter: string | null;
  status: string;
}

/** Andere Gespräche, die gerade auf dem laufenden Modell arbeiten: Der Wechsel nimmt es ihnen mitten im Satz. */
export function interruptedBySwitch(view: ChatEnginesView, sessions: readonly WorkingLike[], ownId: string | null): number {
  return sessions.filter((s) => s.id !== ownId && s.status === "working" && s.adapter !== null && view.adapters.includes(s.adapter)).length;
}

export function startingEngine(view: ChatEnginesView | null): ChatEngine | null {
  return view?.engines.find((engine) => engine.state === "starting") ?? null;
}

const providerOf = (model: string): string => model.split("/")[0] ?? "";

/**
 * Auf diesem Rechner antwortet immer nur ein Modell. Ein Ziel, dessen Anbieter zu diesen Engines gehört, ist nur mit dem
 * Modell der laufenden erreichbar — die übrigen stünden in der Liste und liefen ins Leere (sim/P0082).
 */
export function reachableTargets<T extends { adapter: string; model: string | null }>(targets: readonly T[], view: ChatEnginesView | null): T[] {
  const engines = view?.engines ?? [];
  return targets.filter(({ adapter, model }) => {
    if (model === null) return true;
    const local = engines.filter((engine) => engine.models[adapter] !== undefined && providerOf(engine.models[adapter]) === providerOf(model));
    return local.length === 0 || local.some((engine) => engine.state === "running" && engine.models[adapter] === model);
  });
}
