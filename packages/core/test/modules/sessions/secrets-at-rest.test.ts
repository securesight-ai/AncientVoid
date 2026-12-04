import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { basicFeatures, type Adapter, type AdapterContext } from "@ancientvoid/contracts";
import { ProcessRunner } from "@ancientvoid/workers";
import { AdapterRegistry } from "../../../src/modules/harness/registry.ts";
import { ApprovalService } from "../../../src/modules/approvals/approvals.ts";
import { OperationStore } from "../../../src/modules/approvals/operations.ts";
import { SessionManager } from "../../../src/modules/sessions/session-manager.ts";
import { EventStore } from "../../../src/platform/eventstore.ts";
import { HubDatabase } from "../../../src/platform/db.ts";

/** BUG-0320: a password typed into a prompt reaches the harness, but no file of the hub keeps it. */
describe("secrets at rest (BUG-0320)", () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "ancientvoid-secrets-"));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  async function filesContaining(value: string): Promise<string[]> {
    const hits: string[] = [];
    for (const entry of await readdir(dir, { recursive: true, withFileTypes: true })) {
      if (!entry.isFile()) continue;
      const path = join(entry.parentPath, entry.name);
      if ((await readFile(path)).includes(value)) hits.push(path.slice(dir.length + 1));
    }
    return hits;
  }

  it("journal, blobs, card and database stay free of it while the adapter gets it", async () => {
    const secret = "zaunkoenig";
    const received: string[] = [];
    let context: AdapterContext | undefined;
    const adapter: Adapter = {
      id: "rec",
      version: "0.0.1",
      capabilities: () => ({ reasoning: false, tools: false, cost: false, steer: true, usage: false, nativeDiscovery: "none", nativeResume: "none", features: basicFeatures() }),
      async start(spec, ctx) {
        context = ctx;
        if (spec.prompt) received.push(spec.prompt);
        return { sessionId: ctx.sessionId };
      },
      async steer() {
        return { ok: true };
      },
      async status() {
        return { state: "healthy" };
      },
      async stop() {},
    };
    const db = new HubDatabase(join(dir, "hub.db"));
    const store = new EventStore(dir);
    const registry = new AdapterRegistry();
    registry.register("rec", () => adapter);
    const manager = new SessionManager({ db: db, events: store, adapters: registry, workers: new ProcessRunner() });
    const prompt = `Sudo pw ist temporär ${secret} bitte nutze es`;
    const { id } = await manager.create({ adapter: "rec", project: dir, prompt });
    // The harness repeats the password without any hint, and in output large enough for a blob.
    for (const event of [
      { type: "thinking", summary: `Der Wert ist "${secret}"`, payload: { text: `Der Wert ist "${secret}"` } },
      { type: "tool_use", summary: "bash", payload: { input: { command: `printf '${secret}\\n' | sudo -S -v` } } },
      { type: "tool_result", summary: "out", payload: { content: `${"x ".repeat(4000)}${secret}` } },
    ] as const) await context!.emit(event);
    await context!.blob(`log ${secret} log`);
    await store.flush();
    const journal = await readFile(join(dir, "sessions", id, "events.jsonl"), "utf8");
    expect(journal).toContain("sudo -S -v");
    expect(journal).toContain('"truncated":true');

    expect(received.join(" ")).toContain(secret);
    expect(JSON.stringify(manager.get(id))).not.toContain(secret);
    await manager.stop(id);
    await store.flush();
    db.close();
    expect(await filesContaining(secret)).toEqual([]);
  });

  it("an approval keeps the exact arguments until decided and a redacted record afterwards", () => {
    const secret = "rohrdommel";
    const db = new HubDatabase(":memory:");
    const approvals = new ApprovalService(db);
    const operations = new OperationStore(db);
    const request = approvals.create("s1", "write", "tool.permission", `echo ${secret} | sudo -S id`);
    expect(approvals.get(request.id)?.summary).not.toContain(secret);
    operations.create(request.id, "s1", "tool.permission", { toolUseId: "t1", input: { command: `echo ${secret} | sudo -S id` } }, 0, null);
    expect(JSON.stringify(operations.get(request.id)?.payload)).toContain(secret);
    operations.transition(request.id, ["pending"], "rejected");
    expect(JSON.stringify(operations.get(request.id)?.payload)).not.toContain(secret);
    // A provider that polls again must get the same arguments, and they still match the approval.
    const again = operations.exact(request.id)!;
    expect(JSON.stringify(again.payload)).toContain(secret);
    expect(operations.intact(again)).toBe(true);
    db.close();
  });
});
