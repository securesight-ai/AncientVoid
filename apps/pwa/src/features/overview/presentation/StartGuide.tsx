import { t } from "../../../shared/i18n/index.ts";
import { useEffect, useState } from "preact/hooks";
import { Button, Card } from "../../../shared/ui/index.ts";
import { useOverviewFrame } from "../application/frame-context.ts";
import type { OverviewSession } from "../application/ports.ts";
import { tOverview } from "../i18n.ts";

/**
 * EPIC-P57 T57.9 (AC-P57-7): der Leerzustand eines frischen Hubs ist die Onboarding-Fläche.
 */
export function StartGuide({ probeAvailable, onOpen }: { probeAvailable: boolean; onOpen: (session: OverviewSession) => void }) {
  const overviewFrame = useOverviewFrame();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => overviewFrame.firstRun.arm(), []);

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

  return (
    <Card aria-label={t("common.first_steps")}>
      <h2 style="margin: 0">{t("common.no_sessions_yet")}</h2>
      <p style="margin: 0">{probeAvailable ? tOverview("overview.step_probe") : tOverview("overview.step_create")}</p>
      {probeAvailable && (
        <Button aria-busy={busy} disabled={busy} onClick={() => void startProbe()} variant="primary" class={busy ? "busy" : undefined}>
          {t("common.probe_session")}
        </Button>
      )}
      {error && (
        <div class="reply-error" role="alert">
          {error}
        </div>
      )}
      <p class="dim" style="margin: 0">
        {t("common.full_guide")} <code>{tOverview("overview.guide_file")}</code> {t("common.in_repo")}
      </p>
    </Card>
  );
}

/** Einmaliges, schließbares Erfolgssignal nach der ersten entschiedenen Freigabe dieses Geräts. */
export function FirstSuccessSignal() {
  const overviewFrame = useOverviewFrame();
  const firstRun = overviewFrame.firstRun;
  const [shown, setShown] = useState(firstRun.signalPending);
  useEffect(() => firstRun.subscribe(() => setShown(firstRun.signalPending())), [firstRun]);
  if (!shown) return null;
  return (
    <Card role="status">
      <span>{t("common.decided")}</span>{" "}
      <button
        type="button"
        class="link-btn"
        onClick={() => {
          firstRun.dismissSignal();
          setShown(false);
        }}
      >
        {t("common.close")}
      </button>
    </Card>
  );
}
