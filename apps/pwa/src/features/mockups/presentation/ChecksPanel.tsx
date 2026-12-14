import { t } from "../../../shared/i18n/index.ts";
import { parseFindingKey, findingsOfScreen } from "../domain/model.ts";
import type { CheckReport } from "../domain/model.ts";

export function ChecksPanel({ report, screenId, onJump }: { report: CheckReport | null; screenId: string; onJump: (key: string | undefined) => void }) {
  if (!report) {
    return (
      <p class="mk-hint" data-testid="mk-checks-none">
        {t("mockups.checks_none")}
      </p>
    );
  }
  const own = findingsOfScreen(report, screenId);
  return (
    <section class="mk-checks" data-testid="mk-checks" aria-label={t("mockups.checks")}>
      <h3>{t("mockups.checks")}</h3>
      <p class="mk-checks-counts">
        <span class={`mk-tier mk-tier-floor${report.floor > 0 ? " on" : ""}`} data-testid="mk-checks-floor">
          {t("mockups.tier_floor", { count: report.floor })}
        </span>
        <span class="mk-tier mk-tier-reflex">{t("mockups.tier_reflex", { count: report.reflex })}</span>
        <span class="mk-tier mk-tier-finish">{t("mockups.tier_finish", { count: report.finish })}</span>
        <span class="mk-checks-age">{t("mockups.checks_age", { at: new Date(report.generatedAt).toLocaleString() })}</span>
      </p>
      {report.renderMissing !== null && (
        <p class="mk-floor-warn" role="alert" data-testid="mk-checks-render-missing">
          {t("mockups.checks_render_missing", { reason: report.renderMissing })}
        </p>
      )}
      {report.review && (
        <p class="mk-hint" data-testid="mk-checks-review">
          {t("mockups.checks_review", { floor: report.review.floor, reflex: report.review.reflex, finish: report.review.finish })}
        </p>
      )}
      {own.length === 0 ? (
        <p class="mk-hint">{t("mockups.checks_screen_clean")}</p>
      ) : (
        <ul class="mk-findings">
          {own.map((f, i) => (
            <li key={`${f.rule}${f.at ?? ""}${i}`} class={`mk-finding mk-finding-${f.tier}`} data-testid="mk-finding">
              <button type="button" class="mk-chip" disabled={parseFindingKey(f.screen) === null} onClick={() => onJump(f.screen)}>
                {f.screen ?? screenId}
              </button>{" "}
              <strong>{f.title}</strong> — {f.message}
              {f.at ? <code> {f.at}</code> : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
