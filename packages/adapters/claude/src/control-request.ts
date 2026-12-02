import type { AdapterContext, ToolPermissionAnswer } from "@ancientvoid/contracts";

/** maki (stream-json) erwartet `behavior` direkt in `response`, nicht Claudes Verschachtelung. */
export function usesDirectControl(command: string, controlResponse?: "nested" | "direct"): boolean {
  if (controlResponse === "direct") return true;
  if (controlResponse === "nested") return false;
  const base = command.split(/[/\\]/).pop() ?? command;
  return base === "maki" || base === "maki.exe";
}

export function permissionFromControl(raw: Record<string, unknown>): { requestId: string; toolName: string; input: Record<string, unknown> } | null {
  const nested = raw.request && typeof raw.request === "object" && !Array.isArray(raw.request) ? raw.request as Record<string, unknown> : undefined;
  const requestId = typeof raw.request_id === "string" ? raw.request_id : typeof nested?.request_id === "string" ? nested.request_id : undefined;
  if (!requestId) return null;
  const toolName = typeof nested?.tool_name === "string" ? nested.tool_name : typeof nested?.toolName === "string" ? nested.toolName : "tool";
  const input = nested?.input && typeof nested.input === "object" && !Array.isArray(nested.input) ? nested.input as Record<string, unknown> : {};
  return { requestId, toolName: toolName.slice(0, 200), input };
}

export function controlResponseLine(requestId: string, answer: Pick<ToolPermissionAnswer, "behavior"> & { message?: string }): string {
  const response = answer.behavior === "allow"
    ? { request_id: requestId, behavior: "allow" as const }
    : { request_id: requestId, behavior: "deny" as const, ...(answer.message ? { message: answer.message.slice(0, 300) } : {}) };
  return `${JSON.stringify({ type: "control_response", response })}\n`;
}

export async function answerDirectControl(
  raw: Record<string, unknown>,
  write: (line: string) => void,
  ctx: AdapterContext,
  askHub: boolean,
): Promise<void> {
  const asked = permissionFromControl(raw);
  if (!asked) {
    ctx.emit({ type: "system", summary: "maki: control_request ohne request_id — unbeantwortet", payload: { kind: "claude.control_request_invalid" } });
    return;
  }
  const deny = (message: string) => write(controlResponseLine(asked.requestId, { behavior: "deny", message }));
  if (!askHub || !ctx.requestToolPermission) {
    ctx.emit({ type: "system", summary: "maki: keine Freigabe-Brücke — Aufruf abgelehnt", payload: { kind: "claude.control_request_denied", requestId: asked.requestId } });
    deny("Hub-Gate nicht verfügbar");
    return;
  }
  const answer = await ctx.requestToolPermission({
    toolName: asked.toolName,
    input: asked.input,
    toolUseId: asked.requestId.slice(0, 200),
  });
  write(controlResponseLine(asked.requestId, answer));
}
