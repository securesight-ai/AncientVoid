/** ADR-0094: Der GitHub-Token liegt neben der GitLab-Forge-Verknüpfung
 * (ADR-0056) — issues.tokenFile gewinnt, sonst forge.github.tokenFile.
 * Ohne Token gibt es keine GitHub-Verbindung (fail loud beim Start). */
export function resolveGitHubTokenFile(
  issues: { tokenFile?: string | undefined } | undefined,
  forge: { github?: { tokenFile?: string | undefined } | undefined } | undefined,
): string | null {
  return issues?.tokenFile ?? forge?.github?.tokenFile ?? null;
}
