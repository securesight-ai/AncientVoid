import { t } from "../../../shared/i18n/index.ts";
import { useEffect, useState } from "preact/hooks";
import type { LoopTarget } from "@ancientvoid/contracts";
import { Segmented } from "../../../shared/ui/index.ts";
import type { LoopsClient } from "../application/ports.ts";
import { filterTargets } from "../domain/targets.ts";
import { tLoops } from "../i18n.ts";

const targetKindLabel = (kind: string): string => ({ task: tLoops("loops.targets_kind_task"), epic: tLoops("loops.targets_kind_epic"), bug: tLoops("loops.targets_kind_bug"), adr: tLoops("loops.targets_kind_adr"), prd: tLoops("loops.targets_kind_prd") })[kind] ?? kind;

export function TargetField({ api, loopId, project, label, value, placeholder, onChange }: { api: Pick<LoopsClient, "loopTargets">; loopId: string; project: string; label: string; value: string; placeholder: string; onChange: (next: string) => void }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("");
  const [state, setState] = useState<{ project: string; targets: LoopTarget[]; error?: string } | null>(null);
  useEffect(() => {
    if (!open || !project) return;
    let alive = true;
    api
      .loopTargets(loopId, project)
      .then((targets) => alive && setState({ project, targets }))
      .catch((err) => alive && setState({ project, targets: [], error: err instanceof Error ? err.message : String(err) }));
    return () => {
      alive = false;
    };
  }, [api, loopId, project, open]);
  const current = state?.project === project ? state : null;
  const shown = filterTargets(current?.targets ?? [], query, kind);
  const kinds = [...new Set((current?.targets ?? []).map((t) => t.kind))];
  return (
    <>
      <input type="text" aria-label={label} placeholder={placeholder} value={value} onInput={(e) => onChange((e.target as HTMLInputElement).value)} autocapitalize="off" autocorrect="off" spellcheck={false} />
      <details
        class="loop-targets"
        onToggle={(e) => {
          setOpen((e.target as HTMLDetailsElement).open);
          setQuery("");
        }}
      >
        <summary>{tLoops("loops.targets_pick")}</summary>
        {open && (
          <>
            <input type="search" aria-label={tLoops("loops.targets_search")} placeholder={tLoops("loops.targets_search")} value={query} onInput={(e) => setQuery((e.target as HTMLInputElement).value)} />
            {kinds.length > 1 && <Segmented label={tLoops("loops.targets_kinds")} value={kind} options={[{ value: "", label: tLoops("loops.targets_all") }, ...kinds.map((k) => ({ value: k, label: targetKindLabel(k) }))]} onChange={setKind} />}
            {current?.error ? (
              <div class="tool-gate warn" role="status">
                {tLoops("loops.targets_unavailable", { reason: current.error })}
              </div>
            ) : !current ? (
              <div class="dim">{t("common.loading_short")}</div>
            ) : shown.length === 0 ? (
              <div class="dim">{tLoops("loops.targets_none")}</div>
            ) : (
              <ul class="loop-target-list">
                {shown.map((tgt) => (
                  <li key={`${tgt.kind}:${tgt.id}:${tgt.path}`}>
                    <button type="button" class={tgt.id === value ? "loop-target chosen" : "loop-target"} aria-pressed={tgt.id === value} onClick={() => onChange(tgt.id)}>
                      <span class="loop-target-id">{tgt.id}</span>
                      <span class="loop-target-label">{tgt.label}</span>
                      {tgt.done ? <span class="loop-target-done">{tLoops("loops.targets_done")}</span> : null}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {current && current.targets.length > shown.length ? <div class="dim">{tLoops("loops.targets_more", { n: current.targets.length - shown.length })}</div> : null}
          </>
        )}
      </details>
    </>
  );
}
