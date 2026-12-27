import type { AccessKind } from "@ancientvoid/contracts";
import type { AccessClient, AccessProposalDialogPort, AccessProposalTarget } from "./ports.ts";

/** Der Zustand des Zugang-Dialogs dieser App-Instanz: was gerade offen ist, und wer es hören will. */
export function createProposalDialog(): AccessProposalDialogPort {
  let current: AccessProposalTarget | null = null;
  const listeners = new Set<(target: AccessProposalTarget | null) => void>();
  const publish = (target: AccessProposalTarget | null): void => {
    current = target;
    for (const listener of listeners) listener(target);
  };
  return {
    open: (target) => publish(target),
    close: () => publish(null),
    subscribe(listener) {
      listeners.add(listener);
      listener(current);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/**
 * Was die Karte im Chat braucht (Feature `session`, Hafen `accessProposals`): öffnen und ablehnen.
 * Ein Fehler beim Ablehnen ist dort „war nicht mehr offen“ — die Karte sagt es, ohne den HTTP-Fehler.
 */
export function createProposalCardPort(dialog: AccessProposalDialogPort, api: Pick<AccessClient, "rejectProposal">) {
  return {
    open: (proposalId: string): void => dialog.open({ proposalId }),
    setup: (notice: string, access: AccessKind | undefined, present: boolean): void =>
      dialog.open({ notice, ...(access ? { access } : {}), present }),
    reject: async (proposalId: string): Promise<boolean> => {
      try {
        await api.rejectProposal(proposalId);
        return true;
      } catch {
        return false;
      }
    },
  };
}
