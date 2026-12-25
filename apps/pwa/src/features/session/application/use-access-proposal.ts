import { useState } from "preact/hooks";
import type { AccessProposalPort } from "./frame.ts";

/**
 * EPIC-P124 T124.5: das Ablehnen eines Zugangsvorschlags — erst der zweite Tipp zählt (die Karte bleibt sonst
 * aus einem Versehen weg), `pending` sperrt die Knöpfe, `decided` meldet einen Vorschlag, der nicht mehr offen war.
 */
export function useAccessProposalReject(port: AccessProposalPort | undefined, proposalId: string) {
  const [askAgain, setAskAgain] = useState(false);
  const [pending, setPending] = useState(false);
  const [decided, setDecided] = useState(false);

  async function tap(): Promise<void> {
    if (!port) return;
    if (!askAgain) {
      setAskAgain(true);
      return;
    }
    setPending(true);
    try {
      if (!(await port.reject(proposalId))) setDecided(true);
    } finally {
      setPending(false);
    }
  }

  return { askAgain, pending, decided, tap };
}
