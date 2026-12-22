import { useEffect, useState } from "preact/hooks";
import type { DeploymentIdentity, HarnessInventoryEntry } from "@ancientvoid/contracts";
import { tStatus } from "../i18n.ts";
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

/** T5.1 / ADR-0012: installierte Harnesses mit gemessenen Versionen. */
export function useHarnessInventory() {
  const { api } = useStatusFrame();
  const [items, setItems] = useState<HarnessInventoryEntry[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api
      .inventory()
      .then((res) => setItems(res.items))
      .catch((err) =>
        setError(err instanceof Error ? err.message : tStatus("status.inventory_unreachable")),
      );
  }, []);
  return { items, error };
}
