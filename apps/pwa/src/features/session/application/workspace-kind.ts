/** `workspace.*`-Art eines Event-Payloads — null ohne Art. main_sync zählt aufruferseitig nicht. */
export function workspaceKindOf(payload: unknown): string | null {
  if (typeof payload !== "object" || payload === null || !("kind" in payload)) return null;
  return typeof payload.kind === "string" ? payload.kind : null;
}
