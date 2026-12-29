import type { StudioProject } from "@ancientvoid/contracts";
import { tApps } from "../i18n.ts";

/** Bild- und Bewegungsbeschreibung mit ihren Zufallswerten. */
export function StudioRecipe({ draft, edit }: { draft: StudioProject; edit: (next: StudioProject) => void }) {
  const recipe = draft.recipe;
  const set = (patch: Partial<typeof recipe>) => edit({ ...draft, recipe: { ...recipe, ...patch } });
  return (
    <>
      {(["bild", "bewegung"] as const).map((field, i) => {
        const seed = i === 0 ? "seed" : "videoSeed";
        return (
          <section key={field}>
            <label>
              {tApps(i === 0 ? "apps.studio_image" : "apps.studio_motion")}
              <textarea rows={4} maxLength={2000} value={recipe[field]}
                onInput={(e) => set({ [field]: e.currentTarget.value })} />
            </label>
            <label>
              {i === 0 ? "Boogu" : "Wan"} · {tApps("apps.studio_seed")}
              <input type="number" min={1} max={2147483647} value={recipe[seed]}
                onInput={(e) => set({ [seed]: Number(e.currentTarget.value) })} />
            </label>
          </section>
        );
      })}
    </>
  );
}
