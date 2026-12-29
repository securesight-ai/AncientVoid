import { Button } from "../../../shared/ui/index.ts";
import type { StudioRequest } from "../application/ports.ts";
import { useStudioPreview } from "../application/use-studio.ts";
import { tApps } from "../i18n.ts";

export function StudioPreview({ request, id }: { request: StudioRequest; id: string }) {
  const p = useStudioPreview(request, id);
  return (
    <>
      {p.url && p.load && (
        <a download={(id || "AncientVoid") + ".mp4"} href={p.url}>{tApps("apps.studio_download")}</a>
      )}
      {p.url && (p.load ? <video playsInline controls src={p.url} /> : <img alt={tApps("apps.studio_film")} src={p.url} />)}
      {(!p.load || p.error) && <Button onClick={p.toggle}>{tApps("apps.studio_load")}</Button>}
      {p.error && <p role="alert">{tApps("apps.studio_failed")}</p>}
      {p.article && (
        <details>
          <summary>{tApps("apps.studio_article")}</summary>
          <Button onClick={p.copy}>{tApps(p.copied ? "apps.studio_copied" : "apps.studio_copy")}</Button>
          <pre>{p.article}</pre>
        </details>
      )}
    </>
  );
}
