import { useEffect, useState } from "preact/hooks";
import { remoteHost } from "../../../shared/session/host.ts";
import { loadCheckpoint, type CheckpointState } from "./entire.ts";
import type { GitGraphApiPort } from "./ports.ts";

/** Lädt die Details eines Checkpoints; solange eine andere Id geladen ist oder das Laden läuft: `loading`. */
export function useCheckpoint(api: GitGraphApiPort, target: string, hostId: string | null, id: string): CheckpointState {
  const [loaded, setLoaded] = useState<{ id: string; state: CheckpointState }>({ id: "", state: { status: "loading" } });
  useEffect(() => {
    let alive = true;
    void loadCheckpoint(api, target, id, remoteHost(hostId) !== null).then((state) => {
      if (alive) setLoaded({ id, state });
    });
    return () => {
      alive = false;
    };
  }, [api, target, hostId, id]);
  return loaded.id === id ? loaded.state : { status: "loading" };
}
