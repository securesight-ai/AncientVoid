import type { StudioState } from "@ancientvoid/contracts";
import { useState } from "preact/hooks";
import { Button } from "../../../shared/ui/index.ts";
import { tApps } from "../i18n.ts";

/** Frühere Versionen zurückholen und die letzten Aufträge. */
export function StudioHistory({ rev, jobs, reset, restore }: {
  rev: number;
  jobs: StudioState["jobs"] | undefined;
  reset: () => void;
  restore: (rev: number) => void;
}) {
  const [version, setVersion] = useState(Math.max(1, rev - 1));
  return (
    <>
      <details>
        <summary>{tApps("apps.studio_history")}</summary>
        <div>
          <Button onClick={reset}>{tApps("apps.studio_reset")}</Button>
          {rev > 1 && (
            <>
              <input aria-label={tApps("apps.studio_previous")} type="number" min={1} max={rev} value={version}
                onInput={(e) => setVersion(Number(e.currentTarget.value))} />
              <Button onClick={() => restore(version)}>{tApps("apps.studio_previous")}</Button>
            </>
          )}
        </div>
      </details>
      <details>
        <summary>{tApps("apps.studio_jobs")}</summary>
        {jobs?.map((j) => (
          <p key={j.id} title={j.id}>
            v{j.rev} · {j.action} · {j.state} · {new Date(j.started).toLocaleString()}
          </p>
        ))}
      </details>
    </>
  );
}
