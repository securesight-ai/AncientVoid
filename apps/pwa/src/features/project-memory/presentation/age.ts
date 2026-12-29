import { ageOf } from "../domain/line.ts";
import { tProjectMemory } from "../i18n.ts";

export function ageText(iso: string, now = Date.now()): string {
  const age = ageOf(iso, now);
  return age.unit === "now" ? tProjectMemory("project-memory.age_now") : tProjectMemory(`project-memory.age_${age.unit}`, { n: age.n });
}
