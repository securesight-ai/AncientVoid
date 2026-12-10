/**
 * EPIC-P96 T96.15 / P106 T106.53: Trust-Regel für Evidence und Release-Gate (rein).
 * Allowlist des Hub, sonst bekannte Runner-Präfixe.
 */
const TRUSTED_RUNNER_PREFIXES = ["runner-verifier-", "runner-oracle-", "factory-oracle-"] as const;

export function isTrustedRunner(
  runnerId: string,
  allowlist: readonly string[] | undefined,
): boolean {
  if (allowlist && allowlist.length > 0) {
    return allowlist.includes(runnerId);
  }
  return TRUSTED_RUNNER_PREFIXES.some((p) => runnerId.startsWith(p));
}
