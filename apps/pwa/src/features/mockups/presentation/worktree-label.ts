import { tMockups } from "../i18n.ts";

/** Beschriftung eines Stands: Haupt-Checkout mit allen Entwürfen, sonst Session-Titel oder Branch mit den neuen/geänderten. */
export function worktreeLabel(w: { path: string; branch: string | null; main: boolean; sets: number; changed: number; session: { title: string | null } | null }): string {
  const name = w.main
    ? tMockups("mockups.stand_main", { branch: w.branch ?? "—" })
    : (w.session?.title ?? w.branch ?? w.path.split("/").filter(Boolean).pop() ?? w.path);
  return `${name} · ${w.main ? tMockups("mockups.stand_sets", { count: w.sets }) : tMockups("mockups.stand_changed", { count: w.changed })}`;
}
