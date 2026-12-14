import { t } from "../../../shared/i18n/index.ts";
import type { ForgeIssueSummary } from "../application/ports.ts";

export function ForgeUnlinkedView(props: {
  linkUrl: string;
  issues: ForgeIssueSummary[] | null;
  onLinkUrl: (value: string) => void;
  onLink: () => void;
  onLoadIssues: () => void;
  onStartFromIssue: (issue: ForgeIssueSummary) => void;
}) {
  const { linkUrl, issues } = props;
  return (
    <section class="fp-section">
      <h3>{t("forge.link_mr")}</h3>
      <div class="fp-link-row">
        <input
          type="url"
          placeholder={t("forge.gitlab_placeholder")}
          value={linkUrl}
          onInput={(e) => props.onLinkUrl((e.target as HTMLInputElement).value)}
        />
        <button class="fp-btn" disabled={!linkUrl.trim()} onClick={() => void props.onLink()}>
          {t("forge.link")}
        </button>
      </div>
      <details>
        <summary>{t("forge.issues_source")}</summary>
        <button class="fp-btn" onClick={() => void props.onLoadIssues()}>
          {t("forge.load_issues")}
        </button>
        {issues === null ? null : issues.length === 0 ? (
          <div class="dim">{t("forge.no_open_issues")}</div>
        ) : (
          <ul class="fp-issue-list">
            {issues.map((issue) => (
              <li key={issue.iid}>
                <span class="mono">#{issue.iid}</span> {issue.title}
                <button class="fp-btn small" onClick={() => void props.onStartFromIssue(issue)}>
                  {t("forge.start_session")}
                </button>
              </li>
            ))}
          </ul>
        )}
      </details>
    </section>
  );
}
