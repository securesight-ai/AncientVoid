import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { basicFeatures, type Adapter } from "@ancientvoid/contracts";
import { ProcessRunner } from "@ancientvoid/workers";
import { AccessFile } from "../../../src/features/access/infrastructure/access-file.ts";
import { accessHint, shellWord } from "../../../src/features/access/domain/access-hint.ts";
import { AdapterRegistry } from "../../../../../packages/core/src/platform/adapter-registry.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { HubDatabase } from "../../../../../packages/core/src/platform/db.ts";
import { createSessionManager } from "../../../../../packages/core/test/support/session-manager.ts";

it("nennt Datei, Namen und Aufruf, nie einen Wert (EPIC-P97 T97.5)", () => {
  const state = { path: "/ein pfad/secrets.env", names: [] as string[], problems: [], readAt: null, agentsCanRead: true };
  expect(accessHint(state, "hubctl")).toBeNull();
  const hint = accessHint({ ...state, names: ["API_KEY"] }, "node /h/cli.ts");
  expect(hint).toContain("node /h/cli.ts secrets run NAME[,VARIABLE=NAME] --file '/ein pfad/secrets.env' -- <befehl>");
  expect(hint).toContain("API_KEY");
  expect(shellWord("a'b")).toBe(`'a'\\''b'`);
});

it("gibt den Hinweis dem Agenten einmal je Session mit, nicht in den Chat (AC-P97-5)", async () => {
  const dir = await mkdtemp(join(tmpdir(), "p97-hint-"));
  const path = join(dir, "secrets.env");
  await writeFile(path, "API_KEY=Sanddorn-5521-Fels\n", { mode: 0o600 });
  const file = new AccessFile({ path });
  file.start();
  const received: string[] = [];
  const adapter: Adapter = {
    id: "rec",
    version: "0.0.1",
    capabilities: () => ({ reasoning: false, tools: false, cost: false, steer: true, usage: false, nativeDiscovery: "none", nativeResume: "none", features: basicFeatures() }),
    start: async (spec, ctx) => {
      received.push(spec.prompt ?? "");
      return { sessionId: ctx.sessionId };
    },
    steer: async (_handle, input) => {
      if (input.kind === "prompt") received.push(input.text);
      return { ok: true };
    },
    status: async () => ({ state: "healthy" }),
    stop: async () => {},
  };
  const registry = new AdapterRegistry();
  registry.register("rec", () => adapter);
  const db = new HubDatabase(join(dir, "hub.db"));
  const store = new EventStore(dir);
  const sessions = createSessionManager({ db: db, events: store, adapters: registry, workers: new ProcessRunner(), access: { file, command: "hubctl" } });
  try {
    const started = await sessions.create({ adapter: "rec", project: dir, workspaceMode: "direct", prompt: "Erster Auftrag" });
    await sessions.steer(started.id, { kind: "prompt", text: "Zweiter" });
    const bare = await sessions.create({ adapter: "rec", project: dir, workspaceMode: "direct", confirmSharedFolder: true });
    await sessions.steer(bare.id, { kind: "prompt", text: "/befehl" });
    await sessions.steer(bare.id, { kind: "prompt", text: "Dritter" });
    expect(received[0]).toMatch(/^Erster Auftrag\n\n\[AncientVoid\][\s\S]*API_KEY/);
    expect(received.slice(1, -1)).toEqual(["Zweiter", "", "/befehl"]);
    expect(received.at(-1)).toMatch(/^Dritter\n\n\[AncientVoid\]/);
    expect(received.join()).not.toContain("Sanddorn");
    await store.flush();
    const prompts = (await store.replay(started.id)).filter((e) => e.type === "user");
    expect(JSON.stringify(prompts)).not.toContain("[AncientVoid]");
  } finally {
    file.stop();
    await sessions.shutdown();
    db.close();
    await rm(dir, { recursive: true, force: true });
  }
});
