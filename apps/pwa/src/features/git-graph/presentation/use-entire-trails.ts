import { useEffect, useState } from "preact/hooks";
import { t } from "../../../shared/i18n/index.ts";
import { remoteHost } from "../../../shared/session/host.ts";
import { loadEntire, type EntireView } from "../application/entire.ts";
import type { GitGraphApiPort } from "../application/ports.ts";

export function useEntireTrails(api: GitGraphApiPort, target: string, hostId: string | null): EntireView {
  const [state, setState] = useState<{ key: string; view: EntireView }>({ key: "", view: { status: "loading" } });
  const remote = remoteHost(hostId) !== null;
  const key = `${hostId ?? ""}|${target}`;
  useEffect(() => {
    // ADR-0132 Punkt 8: über die Flotte ist Entire nicht erreichbar — gar nicht erst fragen.
    if (remote) return;
    let alive = true;
    setState({ key, view: { status: "loading" } });
    void loadEntire(api, target, (view) => setState({ key, view }), () => alive);
    return () => {
      alive = false;
    };
  }, [api, target, key, remote]);
  if (remote) return { status: "unavailable", message: t("git-graph.entire_remote") };
  // Nach einem Zielwechsel nie den Stand des vorigen Ziels zeigen.
  return state.key === key ? state.view : { status: "loading" };
}
