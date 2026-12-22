import { useState } from "preact/hooks";
import type { Swarm } from "@ancientvoid/contracts";
import type { SwarmClient } from "./ports.ts";

export interface NewSwarmDraft {
  title: string;
  goal: string;
  project: string;
  adapters: string[];
  coordinatorAdapter: string;
  maxParallel: number;
  /** ADR-0077 (T60.8): Modell-Allowlist — Komma-getrennt; leer = nur Adapter-Standardmodelle. */
  modelsText: string;
}

/** Neuen Swarm starten: Pflichtfelder prüfen, Rahmen bauen, Start melden. */
export function useNewSwarm(hub: SwarmClient, onCreated: (swarm: Swarm) => void) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const start = async (draft: NewSwarmDraft) => {
    setError("");
    if (!draft.title.trim() || !draft.goal.trim() || draft.adapters.length === 0) {
      setError("Titel, Ziel und mindestens ein Adapter sind nötig.");
      return;
    }
    const models = draft.modelsText.split(",").map((m) => m.trim()).filter((m) => m.length > 0);
    setBusy(true);
    try {
      const swarm = await hub.swarmStart({
        title: draft.title.trim(),
        goal: draft.goal.trim(),
        project: draft.project,
        frame: {
          adapters: draft.adapters,
          coordinatorAdapter: draft.coordinatorAdapter.trim() || null,
          models,
          maxTasks: 8,
          maxDispatchesPerTask: 2,
          maxParallel: draft.maxParallel,
        },
        plan: null,
      });
      onCreated(swarm);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Start fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  };
  return { error, busy, start };
}
