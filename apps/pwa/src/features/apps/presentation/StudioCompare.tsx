import { useState } from "preact/hooks";
import { Button } from "../../../shared/ui/index.ts";
import type { StudioRequest } from "../application/ports.ts";
import { useStudioCompare } from "../application/use-studio-compare.ts";
import { tApps } from "../i18n.ts";

export function StudioCompare({ request, rev, disabled }: { request: StudioRequest; rev: number; disabled: boolean }) {
  const [other, setOther] = useState(Math.max(1, rev - 1));
  const c = useStudioCompare(request);
  return (
    <section ref={c.box}>
      <div>
        <Button disabled={disabled} onClick={() => c.setVersions([rev])}>
          {tApps("apps.studio_view")} · v{rev}
        </Button>
        {rev > 1 && (
          <>
            <input aria-label="B" type="number" min={1} max={rev - 1} value={other}
              onInput={(e) => setOther(Number(e.currentTarget.value))} />
            <Button disabled={disabled || !Number.isInteger(other) || other < 1 || other >= rev}
              onClick={() => c.setVersions([rev, other])}>
              {tApps("apps.studio_compare")}
            </Button>
          </>
        )}
      </div>
      {c.failed && <p role="alert">{tApps("apps.studio_missing_cut")}</p>}
      {!!c.versions.length && (
        <>
          <div class="studio-pair" aria-busy={!c.failed && !c.urls.length}>
            {c.urls.map((url, i) => (
              <figure key={url}>
                <video muted playsInline src={url} onEnded={() => c.seek(c.last)}
                  onTimeUpdate={(e) => { if (!i) c.follow(e.currentTarget.currentTime); }} />
                <figcaption>
                  {i ? "B" : "A"} · v{c.versions[i]}{" "}
                  <a href={url} download={"approvals-v" + c.versions[i] + ".mp4"}>{tApps("apps.studio_download")}</a>
                </figcaption>
              </figure>
            ))}
          </div>
          {!!c.urls.length && (
            <>
              <input aria-label={tApps("apps.studio_frames")} type="range" min={0} max={c.last} value={c.frame}
                onInput={(e) => c.seek(Number(e.currentTarget.value))} />
              <div>
                <Button onClick={c.toggle}>{tApps(c.playing ? "apps.studio_pause" : "apps.studio_play")}</Button>
                <Button onClick={() => c.seek(c.frame - 1)}>−1</Button>
                <code>{c.frame} / {c.last}</code>
                <Button onClick={() => c.seek(c.frame + 1)}>+1</Button>
              </div>
            </>
          )}
          <Button onClick={() => c.setVersions([])}>{tApps("apps.studio_close")}</Button>
        </>
      )}
    </section>
  );
}
