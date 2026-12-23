import { useState } from "preact/hooks";
import { useAppsFrame } from "../application/frame-context.ts";
import { useAppEntry } from "../application/use-apps.ts";
import { tApps } from "../i18n.ts";
import { Button } from "../../../shared/ui/index.ts";
import { OPENS_TEXT, PROBLEM_TEXT } from "./texts.ts";

const LOAD_PROBLEM_TEXT = { invalid: "apps.error_invalid_list", unsupported: "apps.error_unsupported", unavailable: "apps.error_unavailable" } as const;

/**
 * EPIC-P115 T115.3: eine App als Seite (`#/apps/<uuid>`). Erst prüfen, dann rendern: ein Rahmen entsteht
 * nur für ein freigegebenes Ziel, und nichts öffnet von selbst — ein externer Link erst nach dem Klick.
 * „Extern öffnen“ steht außerhalb des Rahmens und ist sofort bedienbar, auch wenn die Seite das
 * Einbetten verweigert (ein Ladeereignis des Rahmens belegt keinen Erfolg).
 */
export function AppPage({ appId }: { appId: string }) {
  const frame = useAppsFrame();
  const { state, entry } = useAppEntry(appId);
  const [openFailed, setOpenFailed] = useState(false);
  if (state.status !== "ok") {
    return (
      <div class="app-view" data-testid="app-page">
        <p class="push-status warn" role="alert">{tApps(LOAD_PROBLEM_TEXT[state.status])}</p>
      </div>
    );
  }
  if (!entry) {
    return (
      <div class="app-view" data-testid="app-page">
        <p class="push-status warn" role="alert">{tApps("apps.page_removed")}</p>
      </div>
    );
  }
  const verdict = frame.judge(entry);
  const url = entry.kind === "obsidian" ? null : entry.url;
  // Der externe Weg gilt für jedes gültige HTTPS-Ziel, auch wenn sein Ursprung nicht zum Einbetten freigegeben ist.
  const external = url !== null && !frame.judge({ ...entry, kind: "external", url }).problem;
  return (
    <div class="app-view" data-testid="app-page" data-app-id={entry.id}>
      {verdict.problem && (
        <p class="push-status warn" role="alert">{tApps(PROBLEM_TEXT[verdict.problem])} {tApps("apps.page_fix")}</p>
      )}
      <div class="app-view-bar">
        <span class="dim">{tApps("apps.opens_as")}: {tApps(OPENS_TEXT[verdict.kind])}</span>
        {external && url && (
          <Button variant="primary" onClick={() => setOpenFailed(!frame.openExternal(url))}>{tApps("apps.open_external")}</Button>
        )}
      </div>
      {openFailed && <p class="push-status warn" role="alert">{tApps("apps.open_failed")}</p>}
      {verdict.kind === "embed" && !verdict.problem && url && (
        <iframe class="app-frame" title={entry.name} src={url} sandbox="allow-scripts allow-same-origin" referrerPolicy="no-referrer" />
      )}
    </div>
  );
}
