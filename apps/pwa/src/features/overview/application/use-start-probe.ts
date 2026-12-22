import { useState } from "preact/hooks";
import { tOverview } from "../i18n.ts";
import { useOverviewFrame } from "./frame-context.ts";
import type { OverviewSession } from "./ports.ts";

/** EPIC-P57 T57.9: Probe-Session im ersten Projekt des Hubs anlegen; Fehler als Text. */
export function useStartProbe(onOpen: (session: OverviewSession) => void) {
  const overviewFrame = useOverviewFrame();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const startProbe = async () => {
    setBusy(true);
    setError("");
    try {
      const { projects } = await overviewFrame.api.projects();
      const project = projects[0]?.path;
      if (!project) {
        setError(tOverview("overview.no_project"));
        return;
      }
      onOpen(await overviewFrame.api.createSession({ adapter: "dummy", project }));
    } catch (err) {
      setError(err instanceof Error ? tOverview("overview.probe_failed_detail", { message: err.message }) : tOverview("overview.probe_failed"));
    } finally {
      setBusy(false);
    }
  };

  return { busy, error, startProbe };
}
