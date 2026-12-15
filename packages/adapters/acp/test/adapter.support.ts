import type { AdapterContext, EmittedEvent, ToolPermissionRequest } from "@ancientvoid/contracts";
import { makeRecordingContext } from "@ancientvoid/adapter-testkit";
import { ProcessRunner } from "@ancientvoid/workers";
import { standIn } from "../../../../e2e/support/stand-in.ts";

export const agent = standIn("acp-agent");

/** A context with a real child process worker and the given hub answers. */
export function context(opts: { answer?: "allow" | "deny"; asked?: ToolPermissionRequest[]; turns?: string[] } = {}) {
  const runner = new ProcessRunner();
  const ctx = makeRecordingContext({
    workdir: process.cwd(),
    spawnWorker: (cmd, o) => runner.spawn({ name: "acp-test", cwd: process.cwd(), cmd, ...(o?.env ? { env: o.env } : {}) }),
    ...(opts.answer
      ? {
          requestToolPermission: async (req: ToolPermissionRequest) => {
            opts.asked?.push(req);
            return opts.answer === "allow" ? { behavior: "allow" as const, updatedInput: req.input } : { behavior: "deny" as const, message: "nein" };
          },
        }
      : {}),
    turn: (state: "working" | "idle") => opts.turns?.push(state),
  } as Partial<AdapterContext>);
  return ctx;
}

export const texts = (events: EmittedEvent[], type: string) => events.filter((e) => e.type === type).map((e) => (e.payload as { text?: string }).text);
