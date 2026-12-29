import { useRef, useState } from "preact/hooks";
import { Button, Select } from "../../../shared/ui/index.ts";
import type { StudioRequest } from "../application/ports.ts";
import { STUDIO } from "../application/use-apps.ts";
import { useStudio } from "../application/use-studio.ts";
import { tApps } from "../i18n.ts";
import { StudioEditor } from "./StudioEditor.tsx";
import { StudioPreview } from "./StudioPreview.tsx";

const actions = ["status", "inventar", "start", "stop", "platz"] as const;

export function StudioPage({ request }: { request: StudioRequest }) {
  const studio = useStudio(request);
  const { state } = studio;
  const [id, setId] = useState("");
  const monitor = useRef<HTMLDivElement>(null), desk = useRef<HTMLDivElement>(null);
  const run = (action: (typeof actions)[number]) => {
    if (action !== "platz" || confirm(tApps("apps.studio_confirm"))) void studio.run(action);
  };
  return (
    <section class="studio-panel">
      <div ref={monitor} class="studio-monitor">
        <div class="studio-head">
          <small>{tApps("apps.studio_gallery")}</small>
          <button type="button" class="studio-jump" onClick={() => desk.current?.scrollIntoView({ block: "start" })}>
            {tApps("apps.studio_render")} ↑
          </button>
          <code>{studio.films.length} / 9:16</code>
        </div>
        <Select<string> label={tApps("apps.studio_collection")} value={id} onChange={setId}
          options={[
            { value: "", label: tApps("apps.studio_film") },
            ...studio.films.map((value) => ({ value, label: value.slice(0, -17) })),
          ]} />
        <StudioPreview key={id || String(studio.cut)} request={request} id={id} />
        <details class="studio-engine">
          <summary>{tApps("apps.studio_engine")}</summary>
          <div class="app-view-bar">
            {actions.map((action) => (
              <Button key={action} variant="subtle" disabled={studio.pending || !state || !!state.busy}
                onClick={() => run(action)}>
                {tApps(`apps.studio_${action}`)}
              </Button>
            ))}
          </div>
        </details>
        {studio.failed && <p role="alert">{tApps("apps.studio_failed")}</p>}
        <pre role="status">{state ? state.busy || state.result : tApps("apps.studio_offline")}</pre>
      </div>
      <div ref={desk} class="studio-desk">
        <div class="studio-head">
          <small>{tApps("apps.studio_render")}</small>
          <button type="button" class="studio-jump" onClick={() => monitor.current?.scrollIntoView({ block: "start" })}>
            {tApps("apps.studio_gallery")} ↓
          </button>
          <code>{state ? state.busy || tApps("apps.studio_ready") : "—"}</code>
        </div>
        <h2>{STUDIO.name}</h2>
        <StudioEditor request={request} state={state} refresh={studio.refresh} />
      </div>
    </section>
  );
}
