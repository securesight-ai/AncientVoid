import { useState } from "preact/hooks";
import { Button } from "../../../shared/ui/index.ts";
import { useCompanionFiles } from "../application/use-companion-files.ts";
import { ATLAS, type Companion } from "../domain/companion.ts";
import { Sprite, useGallery, original } from "./Nyx.tsx";
import { tNyx } from "../i18n.ts";

const unitPixels = " × 64 px";
const unitTime = "ms";
const states = ["quiet", "question", "approval", "working", "success", "error", "offline"] as const;

export function CompanionEditor() {
  const { active, items } = useGallery();
  const [item, setItem] = useState<Companion>(() => items.find((x) => x.id === active) ?? original());
  const { busy, error, run, upload, replace, gallery } = useCompanionFiles(item, setItem);
  const invalid = !item.name.trim() || item.timing.some((ms) => !Number.isInteger(ms) || ms < 50 || ms > 2000);
  const names = tNyx("nyx.companion_states").split("|");
  function select(id: string, list = items) {
    gallery.save({ active: id, items: list });
    setItem(list.find((x) => x.id === id) ?? original());
  }
  function save() {
    const next = { ...item, id: item.id || crypto.randomUUID(), name: item.name.trim() };
    select(next.id, [...items.filter((x) => x.id !== next.id), next]);
  }

  return <details class="companion-editor">
    <summary>{tNyx("nyx.companion_title")}</summary>
    <fieldset disabled={busy}>
      <label>{tNyx("nyx.companion_active")}
        <select value={active} onChange={(e) => { const id = e.currentTarget.value; void run(() => select(id)); }}>
          <option value="">{original().name}</option>
          {items.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
      </label>
      <details>
        <summary>{tNyx("nyx.companion_guide")}</summary>
        <p>{tNyx("nyx.companion_instructions")}</p>
        <p>{tNyx("nyx.companion_prompt")}</p>
        <p>{tNyx("nyx.companion_zip")}</p>
      </details>
      <Button onClick={() => run(() => gallery.downloadCompanion(original()))}>{tNyx("nyx.companion_template")}</Button>
      <label>{tNyx("nyx.companion_upload")}
        <input type="file" accept=".zip" onChange={(e) => {
          const file = e.currentTarget.files?.[0];
          e.currentTarget.value = "";
          if (file) void upload(file);
        }} />
      </label>
      {error && <p role="alert">{tNyx("nyx.companion_error")}</p>}
      <label>{tNyx("nyx.companion_name")}<input maxLength={40} value={item.name} onInput={(e) => setItem({ ...item, name: e.currentTarget.value })} /></label>
      {states.map((state, index) => <div class="companion-row" key={state}>
        <Sprite state={state} figure={item} size={48} />
        <label>{names[index]} · {ATLAS[index].frames}{unitPixels}
          <input type="file" accept="image/png" multiple onChange={(e) => {
            const files = Array.from(e.currentTarget.files ?? []);
            e.currentTarget.value = "";
            if (files.length) void replace(index, files);
          }} />
        </label>
        <label>{unitTime}<input type="number" min={50} max={2000} value={item.timing[index]} aria-label={names[index] + " ms"}
          onInput={(e) => setItem({ ...item, timing: item.timing.map((ms, i) => i === index ? e.currentTarget.valueAsNumber : ms) })} /></label>
      </div>)}
      <Button variant="primary" disabled={invalid} onClick={() => run(save)}>{tNyx("nyx.companion_save")}</Button>
      <Button disabled={invalid} onClick={() => run(() => gallery.downloadCompanion(item))}>{tNyx("nyx.companion_export")}</Button>
      <Button onClick={() => run(() => select(""))}>{tNyx("nyx.companion_reset")}</Button>
      {item.id && active === item.id && <Button variant="danger" onClick={() => run(() => select("", items.filter((x) => x.id !== active)))}>{tNyx("nyx.companion_remove")}</Button>}
    </fieldset>
  </details>;
}
