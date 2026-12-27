/**
 * Masks what only LOOKS like a secret, so it does not reach a cloud model by
 * accident. A safety net, not a boundary: the broker's own values are removed by
 * `redact.ts` inside the daemon, whatever is set here.
 *
 * `AV_GEHEIMNISSE=sichtbar` (the hub sets it for local models) switches it off.
 */
import { Transform } from "node:stream";

export const MARK = "‹geheim›";

export const masking = (env: NodeJS.ProcessEnv): boolean => env.AV_GEHEIMNISSE !== "sichtbar";

const RULES: [RegExp, string][] = [
  // ENV style, upper case only: source code like `const token = read()` stays.
  [/\b([A-Z0-9_]*(?:API_?KEY|TOKEN|SECRET|PASSWORD|PASSWD|PASSWORT)[A-Z0-9_]*)(=["']?|: +["']?)(?![$/.<‹*])[^\s"',;]{8,}/g, `$1$2${MARK}`],
  [/("(?:api[_-]?key|token|secret|password|client_secret|access_token|refresh_token)"\s*:\s*")[^"]{8,}(?=")/gi, `$1${MARK}`],
  [/\b(Bearer\s+)(?=[A-Za-z0-9._~+/=-]*\d)[A-Za-z0-9._~+/=-]{16,}/g, `$1${MARK}`],
  [/\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_\w{36,}|glpat-[\w-]{20,}|sk-[\w-]{24,}|AKIA[0-9A-Z]{16}|AIza[\w-]{35}|xox[baprs]-[A-Za-z0-9-]{10,}|hf_[A-Za-z0-9]{30,})/g, MARK],
  [/(-----BEGIN [A-Z ]*PRIVATE KEY-----)[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----)/g, `$1 ${MARK} $2`],
];

export function mask(text: string): string {
  return RULES.reduce((out, [pattern, replacement]) => out.replace(pattern, replacement), text);
}

/** Git and rsync speak binary protocols over ssh; they must pass byte for byte. */
export const isTransfer = (argv: string[]): boolean => argv.some((word) => /\b(git-upload-pack|git-receive-pack|git-upload-archive|rsync --server)\b|^--server$/.test(word));

/** Masks a stream line by line. From the first NUL byte on, it is binary and left alone. */
export function maskStream(): Transform {
  let pending = "";
  let binary = false;
  let inKey = false;
  const line = (text: string): string => {
    if (inKey) {
      if (!/-----END [A-Z ]*PRIVATE KEY-----/.test(text)) return "";
      inKey = false;
      return text;
    }
    if (/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(text) && !/-----END /.test(text)) {
      inKey = true;
      return `${text}${MARK}\n`;
    }
    return mask(text);
  };
  return new Transform({
    transform(chunk: Buffer, _encoding, done) {
      if (binary || chunk.includes(0)) {
        const held = Buffer.from(pending, "latin1");
        binary = true;
        pending = "";
        return done(null, Buffer.concat([held, chunk]));
      }
      // latin1 keeps every byte as it is; the patterns are ASCII.
      const lines = (pending + chunk.toString("latin1")).split(/(?<=\n)/);
      pending = lines.at(-1)!.endsWith("\n") ? "" : lines.pop()!;
      done(null, Buffer.from(lines.map(line).join("").replaceAll(MARK, Buffer.from(MARK).toString("latin1")), "latin1"));
    },
    flush(done) {
      done(null, Buffer.from(line(pending).replaceAll(MARK, Buffer.from(MARK).toString("latin1")), "latin1"));
    },
  });
}

const deep = (value: unknown): unknown => {
  if (typeof value === "string") return mask(value);
  if (Array.isArray(value)) return value.map(deep);
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, deep(inner)]));
};

/**
 * Claude Code hook for `PostToolUse` (mask what the model sees) and `PreToolUse`
 * on Write/Edit (a masked value must not be written back over the real one).
 * Returns the hook's answer, or null when there is nothing to say.
 */
export function maskHook(input: string, env: NodeJS.ProcessEnv): object | null {
  if (!masking(env)) return null;
  const event = JSON.parse(input) as { hook_event_name?: string; tool_input?: unknown; tool_response?: unknown };
  if (event.hook_event_name === "PreToolUse") {
    const { content, new_string: added } = (event.tool_input ?? {}) as { content?: unknown; new_string?: unknown };
    if (![content, added].some((text) => typeof text === "string" && text.includes(MARK))) return null;
    const reason = `Der Text enthält ${MARK}: Das ist ein maskierter Wert. Geschrieben würde die Maske statt des Schlüssels. Ändere nur die Zeilen ohne ${MARK}.`;
    return { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: reason } };
  }
  const masked = deep(event.tool_response);
  if (JSON.stringify(masked) === JSON.stringify(event.tool_response)) return null;
  return { hookSpecificOutput: { hookEventName: "PostToolUse", updatedToolOutput: masked } };
}
