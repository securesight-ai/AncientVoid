/**
 * Fahrt des Harness: wie ein Mensch das Gespräch außerhalb des Hubs fortsetzt (ADR-0036), wie der Hub
 * eine Runde ohne Menschen antreibt (ADR-0140) und welche Schrägstrichbefehle der Harness im
 * getriebenen Modus nachweislich ausführt (ADR-0042). Aus dem Adaptervertrag gelöst, weil dorthin nur
 * die Fähigkeiten gehören, die ein Adapter verspricht.
 */
/**
 * ADR-0036 (EPIC-P17 T17.2): how a human continues this session OUTSIDE the
 * hub — the adapter's own CLI resume invocation, as a template. Display-only:
 * the hub substitutes `{sessionId}` when it knows the provider id, never
 * spawns the command itself.
 */
export interface AdapterResume {
  /** Argv template with `{sessionId}`/`{token}` placeholders. */
  argv: string[];
  /** "native" = the provider session id the adapter surfaced (PcState,
   * discovery); "token" = the adapter-internal resume handle (shown as a
   * placeholder — the hub never interprets `SessionHandle.internal`). */
  ref: "native" | "token";
  /** ADR-0044: start({ args: { resumeSessionId } }) without a new prompt
   * resumes the recorded native session through this adapter's protocol.
   * The adapter owns argv and stream parsing; argv above stays display-only.
   * Requires ref=native. Absent = display-only (ADR-0036 unchanged). */
  hub?: true;
  /** ADR-0044: auto-resume after an interrupt is allowed for this adapter.
   * Requires `hub`; absent = manual resume only. Declared only with
   * evidence that the CLI continues the session identically. */
  auto?: true;
}

/**
 * ADR-0140: one turn of this harness WITHOUT a human — the prompt (and a
 * model) as arguments, no question ever asked. The standard form a loop uses
 * when it drives agents itself (ralph-hub). Declared only with evidence like
 * `resume` (documented for the driven mode or live-verified); absent = not a
 * loop agent, a loop then needs the command spelled out.
 */
export interface AdapterHeadless {
  /** Argv template; `argv[0]` is the CLI as configured. `{prompt}` exactly
   * once, no other whitespace inside a part — loops pass commands as one
   * line. Includes the harness's own unattended switch (a loop has nobody to
   * ask), e.g. `--force`, `--dangerously-skip-permissions`. */
  argv: string[];
  /** Argv part with `{model}` exactly once; the hub inserts it in front of
   * the prompt part (in front of a `--` that separates the prompt). Absent =
   * the harness takes no model at start. */
  model?: string[];
}

/**
 * ADR-0042: a slash command the harness provably executes when driven
 * by the hub — declared only with evidence (documented for the driven mode
 * or live-verified); picker-only commands are never declared.
 */
export interface SlashCommand {
  /** With leading "/", lowercase `[a-z0-9-]`. */
  name: string;
  description: string;
  /** "start": only as the session's first prompt (aider `--message`, no
   * follow-up); "steer": only as a follow-up; "both": everywhere. */
  scope: "start" | "steer" | "both";
}
