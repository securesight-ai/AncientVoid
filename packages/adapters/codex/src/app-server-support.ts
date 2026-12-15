import { spawn } from "node:child_process";
import { spawnArgv } from "@ancientvoid/contracts";
import { type AdapterContext, type ModelOption } from "@ancientvoid/contracts";
import { JsonRpcConnection } from "@ancientvoid/adapter-jsonrpc";
import { toolOf, type CodexItem } from "./app-server-events.ts";

/** Structured provider activity, including children that outlive their spawn tool. */
export function activityOf(item: CodexItem, ctx: AdapterContext, started: boolean): void {
  if (item.type === "subAgentActivity" && item.agentThreadId) {
    ctx.activity?.({ id: `agent:${item.agentThreadId}`, kind: "agent", state: item.kind === "completed" ? "completed" : item.kind === "interrupted" ? "failed" : "running" });
    return;
  }
  if (item.type === "collabAgentToolCall") {
    for (const [id, raw] of Object.entries(item.agentsStates ?? {})) {
      const status = (raw as { status?: string })?.status;
      if (!status) continue;
      ctx.activity?.({ id: `agent:${id}`, kind: "agent", state: status === "running" || status === "pendingInit" ? "running" : status === "completed" || status === "shutdown" ? "completed" : "failed" });
    }
  }
  if (!item.id || !toolOf(item)) return;
  ctx.activity?.({ id: `tool:${item.id}`, kind: "tool", state: started ? "running" : item.status === "failed" || item.status === "interrupted" || item.status === "declined" ? "failed" : "completed", label: toolOf(item)!.name.slice(0, 160) });
}

/** `model/list` from a short-lived `codex app-server`, 20 s at most. */
export function listModels(commandName: string): Promise<ModelOption[]> {
  return new Promise((resolve, reject) => {
    const start = spawnArgv(commandName, ["app-server"]);
    const child = spawn(start.file, start.args, { stdio: ["pipe", "pipe", "ignore"], ...(start.shell ? { shell: true } : {}) });
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error("codex model/list: keine Antwort"));
    }, 20_000);
    const conn = new JsonRpcConnection((line) => child.stdin.write(line), { onNotification: () => undefined, onRequest: async () => null });
    child.stdout.setEncoding("utf8").on("data", (c: string) => conn.feed(c));
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    void (async () => {
      await conn.request("initialize", { clientInfo: { name: "ancientvoid-hub", version: "0.1.0" } });
      conn.notify("initialized", {});
      const res = (await conn.request("model/list", {})) as { data?: { id: string; displayName?: string; hidden?: boolean }[] };
      clearTimeout(timer);
      child.kill("SIGTERM");
      resolve((res.data ?? []).filter((m) => !m.hidden).map((m) => ({ id: m.id, ...(m.displayName ? { label: m.displayName } : {}) })));
    })().catch((err: unknown) => {
      clearTimeout(timer);
      child.kill("SIGKILL");
      reject(err instanceof Error ? err : new Error(String(err)));
    });
  });
}
