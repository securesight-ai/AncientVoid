import { LOOP_ARG, LOOP_DARK_MODE, loopAdapterId, type LoopSessionStarter, type SessionSpec } from "@ancientvoid/contracts";

/** Actor der Sessions, die ein Connector selbst startet (ADR-0113: Agent-Review). */
export const LOOP_REVIEW_ACTOR = "loop-review";

/**
 * Weitere Sessions desselben Connectors, über den SessionManager (sichtbar in
 * der PWA). ADR-0129 §5: nie in `dark` — ein Lauf erzeugt keine Dark-Läufe.
 */
export function internalLoopStarter(connectorId: string, create: (spec: SessionSpec, actor: string) => Promise<{ id: string }>): LoopSessionStarter {
  return async (spec) => {
    if (spec.mode === LOOP_DARK_MODE) return { error: "Ein Loop startet keine Dark-Läufe (ADR-0129)" };
    try {
      const record = await create(
        { adapter: loopAdapterId(connectorId), project: spec.project, ...(spec.goal ? { prompt: spec.goal } : {}), args: { [LOOP_ARG]: spec } } as SessionSpec,
        LOOP_REVIEW_ACTOR,
      );
      return { sessionId: record.id };
    } catch (err) {
      return { error: err instanceof Error ? err.message : "Review-Session nicht startbar" };
    }
  };
}
