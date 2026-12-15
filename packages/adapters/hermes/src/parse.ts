

/** Matches `session_id: <id>` anywhere in a line (live format has a
 * leading blank line; anchor on the `session_id:` marker, not position). */
export const SESSION_ID_RE = /session_id:\s*(\S+)/;

/** ANSI escape sequences a PTY injects — terminal queries (`ESC ] 11 ; ?`),
 * device queries (`ESC [ c`), CR from CRLF, and misc CSI/OSC sequences.
 * Live-captured from the tmux runner pane 2026-10-03:
 * `\x1b]11;?\x1b\\` + `\x1b[c` prefix before the answer. */
// eslint-disable-next-line no-control-regex -- ESC/BEL sind hier der Gegenstand der Regex
export const ANSI_RE = /\x1b(?:\][^\x07\x1b]*(?:\x07|\x1b\\)|\[[0-9;?]*[a-zA-Z]|[=>]|\(B)/g;

/** Strip PTY noise from a chunk. Exported for unit tests. */
export function stripAnsi(s: string): string {
  return s.replace(ANSI_RE, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
}

export function extractSessionId(chunk: string): string | null {
  const lines = stripAnsi(chunk).split("\n");
  for (let i = lines.length - 1; i >= 0; i--) {
    const m = SESSION_ID_RE.exec(lines[i]!);
    if (m) return m[1]!;
  }
  return null;
}

/** Split a spec.model of the form `model[:provider]` (both parts optional,
 * at least one required). Exported for unit tests. */
export function splitModelSpec(model: string): { model?: string; provider?: string } {
  const idx = model.indexOf(":");
  if (idx === -1) return { model };
  const result: { model?: string; provider?: string } = {};
  const modelPart = model.slice(0, idx).trim();
  const providerPart = model.slice(idx + 1).trim();
  if (modelPart) result.model = modelPart;
  if (providerPart) result.provider = providerPart;
  return result;
}

export function buildHermesArgs(
  prompt: string,
  opts: { nativeSessionId?: string; model?: string; provider?: string; extraArgs?: string[] },
): string[] {
  const args = ["chat", "-q", prompt, "--yolo", "-Q", "--pass-session-id"];
  if (opts.nativeSessionId) args.push("--resume", opts.nativeSessionId);
  if (opts.model) args.push("-m", opts.model);
  if (opts.provider) args.push("--provider", opts.provider);
  args.push(...(opts.extraArgs ?? []));
  return args;
}
