/**
 * EPIC-P97 T97.2: recognise in a session that an access is missing. Patterns
 * are what the tools themselves print; each yields the entry name to suggest.
 */
export const ACCESS_KINDS = ["sudo", "ssh", "database", "api"] as const;
export type AccessKind = (typeof ACCESS_KINDS)[number];

export interface AccessNeed {
  access: AccessKind;
  /** Suggested entry name in the secrets file. */
  name: string;
  /** EPIC-P124 (AC-P124-1): where the failing API call went — HTTPS only. Absent when the text names none. */
  target?: string;
  /** Start of the path that failed: its first segment. */
  path?: string;
}

const WEB_URL = /https?:\/\/[^\s"'<>]*/gi;

const MAX_SCAN = 100_000;
const VAR = String.raw`(?<id>[A-Z][A-Z0-9_]{0,60}(?:API_KEY|API_TOKEN|TOKEN|SECRET|PASSWORD|PASSWD))`;

function entry(...parts: (string | undefined)[]): string {
  return parts.filter(Boolean).join("_").toUpperCase().replace(/[^A-Z0-9_]+/g, "_").slice(0, 80);
}

const RULES: readonly { access: AccessKind; pattern: RegExp; name: (id: string | undefined) => string }[] = [
  {
    access: "sudo",
    pattern: /^[ \t]*(?:sudo(?:-rs)?: (?:a password is required|a terminal is required to read the password|no password was provided|interactive authentication is required|\d+ incorrect password attempts?|[Ee]in Passwort ist (?:notwendig|erforderlich))|\[sudo(?:-rs)?\] (?:password for|Passwort für) )/m,
    name: () => "SUDO_PASSWORD",
  },
  {
    access: "ssh",
    pattern: /^[ \t]*(?:(?:[\w.-]{1,64}@(?<id>[\w.-]{1,100})): )?Permission denied \((?:publickey|password|keyboard-interactive|gssapi)[^)\n]{0,100}\)/m,
    name: (id) => entry("SSH", id, "PASSWORD"),
  },
  {
    access: "database",
    pattern: /(?:FATAL|psql|ERROR|[Ee]rror)[^\n]{0,200}?password authentication failed for user "(?<id>[^"\n]{1,64})"/,
    name: (id) => entry("DB", id, "PASSWORD"),
  },
  { access: "database", pattern: /fe_sendauth: no password supplied|^\(error\) NOAUTH Authentication required/m, name: () => "DATABASE_PASSWORD" },
  { access: "database", pattern: /ERROR 1045 \(28000\): Access denied for user '(?<id>[^'\n]{1,64})'/, name: (id) => entry("DB", id, "PASSWORD") },
  {
    access: "api",
    pattern: new RegExp(String.raw`\b${VAR}(?:["']? environment variable)?(?: is)? (?:not set|not defined|missing|required|unset)\b|\b(?<id2>[A-Z][A-Z0-9_]{0,60}(?:API_KEY|API_TOKEN|TOKEN|SECRET|PASSWORD|PASSWD)): (?:unbound variable|parameter (?:null or )?not set)|KeyError: '(?<id3>[A-Z][A-Z0-9_]{0,60}(?:API_KEY|API_TOKEN|TOKEN|SECRET|PASSWORD|PASSWD))'`),
    name: (id) => id ?? "API_KEY",
  },
  {
    access: "api",
    pattern: /^[ \t<]*HTTP\/[\d.]+ 401\b|\b401 Unauthorized\b|"(?:type|code)"\s*:\s*"(?:authentication_error|invalid_api_key)"|Incorrect API key provided|^gh: Bad credentials/m,
    name: () => "API_KEY",
  },
];

/** At most one need per kind: the first rule that matches wins. */
export function detectAccessNeeds(text: string): AccessNeed[] {
  const scanned = text.length > MAX_SCAN ? text.slice(-MAX_SCAN) : text;
  const found = new Map<AccessKind, AccessNeed>();
  for (const rule of RULES) {
    if (found.has(rule.access)) continue;
    const match = rule.pattern.exec(scanned);
    if (!match) continue;
    const id = match.groups?.id ?? match.groups?.id2 ?? match.groups?.id3;
    const where = rule.access === "api" ? failingTarget(scanned, match.index) : undefined;
    found.set(rule.access, { access: rule.access, name: rule.name(id), ...(where ? { target: where.target, path: where.path } : {}) });
  }
  return [...found.values()];
}

/**
 * EPIC-P124 T124.4: the HTTPS address a failing API call names. First the line that failed, otherwise
 * the only HTTPS origin in the text. Several candidates without a line that names one: no guess — the
 * person would have to check a target nobody asked for.
 */
function failingTarget(text: string, at: number): { target: string; path: string } | undefined {
  const end = text.indexOf("\n", at);
  const line = text.slice(text.lastIndexOf("\n", at - 1) + 1, end < 0 ? undefined : end);
  const candidates = line.match(WEB_URL) ?? text.match(WEB_URL) ?? [];
  let chosen: { target: string; path: string } | undefined;
  for (const raw of candidates) {
    // Keine Teiltreffer aus Benutzerinfo, defekten Ports oder mehrdeutigen Zielen.
    if (!/^https:\/\/[a-z0-9.-]+(?::\d+)?(?:[/?#]|$)/i.test(raw) || raw.includes("\\")) return undefined;
    const url = URL.parse(raw);
    if (!url || url.username || url.password) return undefined;
    const target = url.origin;
    const path = "/" + url.pathname.split("/")[1];
    if (chosen && (chosen.target !== target || chosen.path !== path)) return undefined;
    chosen = { target, path };
  }
  return chosen;
}
