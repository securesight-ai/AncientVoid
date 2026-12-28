import { useEffect, useState } from "preact/hooks";
import type { DeploymentIdentity } from "@ancientvoid/contracts";
import { useStatusFrame } from "./frame-context.ts";

/** Welcher Stand läuft auf dem Hub; ohne Antwort bleibt die Karte aus. */
export function useDeployment(): DeploymentIdentity | null {
  const { api } = useStatusFrame();
  const [deployment, setDeployment] = useState<DeploymentIdentity | null>(null);
  useEffect(() => {
    let alive = true;
    void api
      .health()
      .then((health) => {
        if (alive) setDeployment(health.deployment ?? null);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  return deployment;
}
