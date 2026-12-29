import type { StudioState } from "@ancientvoid/contracts";
import { useState } from "preact/hooks";
import { Button } from "../../../shared/ui/index.ts";
import type { StudioRequest } from "../application/ports.ts";
import { useStudioEditor, type StudioNotice } from "../application/use-studio-editor.ts";
import { tApps } from "../i18n.ts";
import { StudioCompare } from "./StudioCompare.tsx";
import { StudioHistory } from "./StudioHistory.tsx";
import { StudioRecipe } from "./StudioRecipe.tsx";
import { frameCount, StudioBalance, StudioStoryboard, TOTAL_FRAMES } from "./StudioStoryboard.tsx";

function noticeText(notice: NonNullable<StudioNotice>): string {
  if (notice.kind === "saved") return tApps("apps.studio_saved");
  if (notice.kind === "valid") return tApps("apps.studio_valid") + " · " + (notice.hits.join(" + ") || tApps("apps.studio_empty"));
  const code = notice.code;
  return tApps(
    code === 409 ? "apps.studio_stale"
      : code === 422 ? "apps.studio_invalid"
        : code === 404 ? "apps.studio_missing"
          : "apps.studio_failed",
  );
}

export function StudioEditor({ request, state, refresh }: {
  request: StudioRequest;
  state: StudioState | null;
  refresh: (cut: boolean) => void;
}) {
  const e = useStudioEditor(request, state, refresh);
  const [shot, select] = useState(0);
  const { doc, draft } = e;
  const discard = () => !e.dirty || confirm(tApps("apps.studio_discard"));
  const reloadButton = (
    <Button disabled={e.pending} onClick={() => { if (discard()) e.reload(); }}>
      {tApps("apps.studio_reload")}
    </Button>
  );
  if (!doc || !draft) return <>{e.notice && noticeText(e.notice)}{reloadButton}</>;
  const frames = frameCount(draft);
  const locked = e.dirty || e.stale || e.pending;
  const run = (action: string) => {
    if (action !== "kino" || confirm(tApps("apps.studio_overwrite"))) e.run(action);
  };
  return (
    <fieldset class="studio-editor" disabled={e.pending}>
      <legend>v{doc.rev} · {frames} / {TOTAL_FRAMES} {tApps("apps.studio_frames")}</legend>
      {state?.orphan && (
        <Button onClick={() => { if (confirm(tApps("apps.studio_checked"))) e.recover(state.orphan!); }}>
          {tApps("apps.studio_recover")}
        </Button>
      )}
      <div class="studio-toolbar">
        <Button disabled={!e.canUndo} onClick={e.undo}>{tApps("apps.studio_undo")}</Button>
        <Button disabled={!e.canRedo} onClick={e.redo}>{tApps("apps.studio_redo")}</Button>
        <code>{(frames / 24).toFixed(2)} {tApps("apps.studio_rate")}</code>
      </div>
      <details open>
        <summary>{tApps("apps.studio_board")}</summary>
        <StudioStoryboard draft={draft} edit={e.edit} shot={shot} select={select} />
        <div>
          <Button disabled={e.blocked} onClick={() => run("montage")}>{tApps("apps.studio_cut")}</Button>
        </div>
        <p>{tApps("apps.studio_cut_hint")}</p>
        <StudioCompare key={doc.rev} request={request} rev={doc.rev} disabled={e.pending || !state} />
        <p>{tApps("apps.studio_local")}</p>
        <div>
          <Button disabled={e.blocked} onClick={() => run("animatic")}>{tApps("apps.studio_timing")}</Button>
          <Button disabled={locked} onClick={() => e.open("animatic")}>{tApps("apps.studio_animatic")}</Button>
        </div>
      </details>
      <details>
        <summary>{tApps("apps.studio_settings")}</summary>
        <p>{tApps("apps.studio_hint")}</p>
        <StudioRecipe draft={draft} edit={e.edit} />
        <div>
          <p>{tApps("apps.studio_hint")}</p>
          {(["bild", "video", "kino"] as const).map((action) => (
            <Button key={action} disabled={e.blocked} onClick={() => run(action)}>{tApps(`apps.studio_${action}`)}</Button>
          ))}
        </div>
        <div>
          {(["motiv", "szene"] as const).map((path) => (
            <Button key={path} disabled={locked} onClick={() => e.open(path)}>{tApps(`apps.studio_${path}`)}</Button>
          ))}
        </div>
      </details>
      {e.preview && (e.preview.image
        ? <img alt={tApps("apps.studio_motiv")} src={e.preview.url} />
        : <video playsInline controls src={e.preview.url} />)}
      <StudioBalance draft={draft} edit={e.edit} shot={shot} />
      {e.dirty && <p>{tApps("apps.studio_unsaved")}</p>}
      {state && e.stale && <p role="alert">{tApps("apps.studio_stale")}</p>}
      {e.notice && <p aria-live="polite">{noticeText(e.notice)}</p>}
      <div class="studio-save">
        <Button onClick={e.check}>{tApps("apps.studio_dry")}</Button>
        <Button variant="primary" disabled={!e.dirty || e.stale || frames !== TOTAL_FRAMES} onClick={e.save}>
          {tApps("apps.studio_save")}
        </Button>
        {reloadButton}
      </div>
      <StudioHistory key={doc.rev} rev={doc.rev} jobs={state?.jobs}
        reset={() => { if (discard()) e.edit(doc.defaults); }}
        restore={(rev) => { if (discard()) e.restore(rev); }} />
    </fieldset>
  );
}
