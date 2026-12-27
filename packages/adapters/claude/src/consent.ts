/**
 * BUG-0488 — die Einwilligung beim Start für „Alles erlauben“ im laufenden Prozess. Live belegt an Claude Code
 * 2.1.353 (27.12.2026) und so in der Doku des CLI: `set_permission_mode bypassPermissions` gelingt nur in einem
 * Prozess, der mit diesem Schalter startete, sonst antwortet die CLI `bypass_not_launched`. Der Schalter allein
 * setzt keinen Modus (`init` meldet den gewählten) und nimmt keine Prüfung vor — ein Werkzeug, das eine Freigabe
 * bräuchte, wird ohne weiteres nicht ausgeführt. Im CLI seit 2.1.138.
 */
export const LAUNCH_CONSENT = "--allow-dangerously-skip-permissions";

/**
 * Ob ein CLI `LAUNCH_CONSENT` kennt: nur Claude Code selbst, erkannt am Namen seines Programms wie bei
 * `usesDirectControl`. Ein anderes CLI (maki, ein Wrapper unter anderem Namen) bricht bei unbekannten
 * Schaltern ab (`error: unknown option`, Exit 1) und startet deshalb ohne.
 */
export function knowsLaunchConsent(command: string): boolean {
  const base = command.split(/[/\\]/).pop() ?? command;
  return base === "claude" || base === "claude.exe";
}
