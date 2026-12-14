import { t } from "../../../shared/i18n/index.ts";

/** Beschriftung eines Stands: Haupt-Checkout mit allen Entwürfen, sonst Session-Titel oder Branch mit den neuen/geänderten. */
export function worktreeLabel(w: { path: string; branch: string | null; main: boolean; sets: number; changed: number; session: { title: string | null } | null }): string {
  const name = w.main
    ? t("mockups.stand_main", { branch: w.branch ?? "—" })
    : (w.session?.title ?? w.branch ?? w.path.split("/").filter(Boolean).pop() ?? w.path);
  return `${name} · ${w.main ? t("mockups.stand_sets", { count: w.sets }) : t("mockups.stand_changed", { count: w.changed })}`;
}
