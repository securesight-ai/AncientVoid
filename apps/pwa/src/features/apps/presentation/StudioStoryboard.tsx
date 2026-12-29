import type { StudioProject } from "@ancientvoid/contracts";
import { Button } from "../../../shared/ui/index.ts";
import { tApps } from "../i18n.ts";

export const TOTAL_FRAMES = 360;
type Props = { draft: StudioProject; edit: (next: StudioProject) => void };

const neighbour = (shot: number) => (shot === 4 ? 3 : shot + 1);
export const frameCount = (draft: StudioProject) => draft.shots.reduce((a, b) => a + b.frames, 0);

/** Die fünf Einstellungen: Längen verteilen und Regienotizen. */
export function StudioStoryboard({ draft, edit, shot, select }: Props & { shot: number; select: (i: number) => void }) {
  const selected = draft.shots[shot]!;
  const adjacent = neighbour(shot);
  const start = draft.shots.slice(0, shot).reduce((a, s) => a + s.frames, 0);
  const pair = selected.frames + draft.shots[adjacent]!.frames;
  const update = (patch: Partial<typeof selected>) =>
    edit({ ...draft, shots: draft.shots.map((x) => (x === selected ? { ...selected, ...patch } : x)) });
  function balance(delta: number) {
    edit({
      ...draft,
      shots: draft.shots.map((s, i) => ({ ...s, frames: s.frames + (i === shot ? delta : i === adjacent ? -delta : 0) })),
    });
  }
  return (
    <>
      <div class="studio-strip">
        {draft.shots.map((s, i) => (
          <button type="button" key={s.id} aria-pressed={i === shot} title={s.id}
            style={`--studio-span: ${Math.max(1, s.frames)}`} onClick={() => select(i)}>
            <b>0{i + 1}</b>
            <span>{s.id}</span>
          </button>
        ))}
      </div>
      <div class="studio-time">
        <b>{selected.id}</b>
        <code>{start} → {start + selected.frames} · {(selected.frames / 24).toFixed(2)} s</code>
      </div>
      <section key={selected.id}>
        <label>
          {selected.id} · {tApps("apps.studio_frames")}
          <input type="number" min={12} max={312} value={selected.frames}
            onInput={(e) => update({ frames: Number(e.currentTarget.value) })} />
        </label>
        <label>
          {tApps("apps.studio_shift")} · {draft.shots[adjacent]!.id}
          <input type="range" min={12} max={Math.max(12, pair - 12)} value={selected.frames} disabled={pair < 24}
            onInput={(e) => balance(Number(e.currentTarget.value) - selected.frames)} />
        </label>
        <label>
          {tApps("apps.studio_note")}
          <textarea rows={2} maxLength={160} value={selected.note}
            onInput={(e) => update({ note: e.currentTarget.value })} />
        </label>
      </section>
    </>
  );
}

/** Weicht die Summe von 360 Bildern ab, bekommt die Nachbar-Einstellung den Rest. */
export function StudioBalance({ draft, edit, shot }: Props & { shot: number }) {
  const rest = TOTAL_FRAMES - frameCount(draft);
  const adjacent = neighbour(shot);
  if (rest === 0) return null;
  return (
    <div role="alert">
      <code>{rest} {tApps("apps.studio_frames")}</code>
      <Button disabled={draft.shots[adjacent]!.frames + rest < 12}
        onClick={() => edit({ ...draft, shots: draft.shots.map((s, i) => (i === adjacent ? { ...s, frames: s.frames + rest } : s)) })}>
        {tApps("apps.studio_balance")} · {draft.shots[adjacent]!.id}
      </Button>
    </div>
  );
}
