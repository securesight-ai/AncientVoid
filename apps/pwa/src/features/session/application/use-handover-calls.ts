import { useMemo } from "preact/hooks";
import type { SessionAwareApi } from "./ports.ts";

/** Schmale Naht für Übergabe-Formulare (kein vollständiger Client nötig). */
export type HandoverApi = Pick<
  SessionAwareApi,
  "repairSession" | "handoverDraft" | "handover" | "adapters" | "adapterModels" | "enhancePrompt"
>;
export type LeadHandoverApi = Pick<SessionAwareApi, "handoverDraft" | "handoverLead" | "adapters" | "adapterModels" | "sessions">;

/** Die Aufrufe der Übergabe (EPIC-P21): die Formulare rufen nur diese, nie den Client. */
export function handoverCalls(api: HandoverApi) {
  return {
    repair: (sessionId: string) => api.repairSession(sessionId),
    draft: (sessionId: string) => api.handoverDraft(sessionId),
    handover: (...args: Parameters<HandoverApi["handover"]>) => api.handover(...args),
    adapters: () => api.adapters(),
    models: (adapterId: string) => api.adapterModels(adapterId),
    enhance: (...args: Parameters<HandoverApi["enhancePrompt"]>) => api.enhancePrompt(...args),
  };
}

/** Die Aufrufe von „Hier weiterarbeiten“ (EPIC-P117 T117.15). */
export function leadHandoverCalls(api: LeadHandoverApi) {
  return {
    draft: (sessionId: string) => api.handoverDraft(sessionId),
    adapters: () => api.adapters(),
    models: (adapterId: string) => api.adapterModels(adapterId),
    sessions: () => api.sessions(),
    handoverLead: (...args: Parameters<LeadHandoverApi["handoverLead"]>) => api.handoverLead(...args),
  };
}

export const useHandoverCalls = (api: HandoverApi) => useMemo(() => handoverCalls(api), [api]);
export const useLeadHandoverCalls = (api: LeadHandoverApi) => useMemo(() => leadHandoverCalls(api), [api]);
