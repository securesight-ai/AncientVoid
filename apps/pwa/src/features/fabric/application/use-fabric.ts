import { useCallback, useEffect, useState } from "preact/hooks";
import type { FabricProjectSummary, FabricProjectView } from "@ancientvoid/contracts";
import { useFabricFrame } from "./frame-context.ts";

const POLL_MS = 8_000;

/** Fabric-Projekte: Liste und gewähltes Projekt (alle 8 s frisch), Öffnen und Soft-Stop/Resume/Abbruch. */
export function useFabric() {
  const { api: client } = useFabricFrame();
  const [projects, setProjects] = useState<FabricProjectSummary[]>([]);
  const [selected, setSelected] = useState<FabricProjectView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const list = await client.fabricList();
      setProjects(list);
      setError(null);
      if (selectedId) {
        const next = await client.fabricGet(selectedId);
        setSelected(next);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [client, selectedId]);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), POLL_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  const open = async (id: string) => {
    setBusy(true);
    try {
      setSelectedId(id);
      setSelected(await client.fabricGet(id));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const control = async (action: "stop" | "resume" | "cancel") => {
    if (!selected) return;
    setBusy(true);
    try {
      const view =
        action === "stop"
          ? await client.fabricStop(selected.projectId)
          : action === "resume"
            ? await client.fabricResume(selected.projectId)
            : await client.fabricCancel(selected.projectId);
      setSelected(view);
      const list = await client.fabricList();
      setProjects(list);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return { projects, selected, selectedId, error, busy, refresh, open, control };
}
