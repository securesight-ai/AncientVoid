import { describe, expect, it } from "vitest";
import { WORKSPACE_OWNERSHIP_ENV, WORKSPACE_SERVICE_PORT_ENV } from "@ancientvoid/contracts";
import { createNodeWorkspaceIo, ServiceSupervisor } from "../../../src/features/workspace/index.ts";
import type { ServiceRowRepository, WorkspaceBlobStore, WorkspaceIo } from "../../../src/features/workspace/application/ports.ts";
import { fetchMainBranch, originRemoteUrl } from "../../../src/features/workspace/application/main-sync-git.ts";
import { sha256 } from "../../../src/features/workspace/application/manifest-resolver.ts";

/** T112.124: I/O ist Parameter — zwei Aufrufe mit verschiedenem I/O beeinflussen sich nicht. */
describe("workspace: I/O als Parameter (T112.124)", () => {
  it("sha256 nutzt genau das übergebene I/O", () => {
    const a = { ...createNodeWorkspaceIo(process.env), sha256Hex: () => "aaaa" };
    const b = { ...createNodeWorkspaceIo(process.env), sha256Hex: () => "bbbb" };
    expect(sha256("x", a)).toBe("aaaa");
    expect(sha256("x", b)).toBe("bbbb");
    expect(sha256("x", a)).toBe("aaaa");
  });

  it("originRemoteUrl fragt git über das übergebene I/O", async () => {
    const calls: string[][] = [];
    const io = {
      ...createNodeWorkspaceIo(process.env),
      execFile: async (_f: string, args: readonly string[]) => {
        calls.push([...args]);
        return { stdout: "git@example.org:x/y.git\n", stderr: "" };
      },
    };
    expect(await originRemoteUrl("/p", io)).toBe("git@example.org:x/y.git");
    expect(calls.length).toBe(1);
    expect(calls[0]).toContain("/p");
  });
});

/** T112.133: Die Umgebung hängt am I/O — das Feature liest kein `process.env`; ein I/O mit eigener Umgebung bleibt für sich. */
describe("workspace: Umgebung als Abhängigkeit (T112.133)", () => {
  const env = { PATH: "/nur/test", HOME: "/home/test" };

  it("fetchMainBranch reicht die Umgebung des I/O plus GIT_TERMINAL_PROMPT=0 an git", async () => {
    const seen: Array<Parameters<WorkspaceIo["execFile"]>[2]> = [];
    const io: WorkspaceIo = {
      ...createNodeWorkspaceIo(env),
      execFile: async (_file, _args, opts) => {
        seen.push(opts);
        return { stdout: "", stderr: "" };
      },
    };
    await fetchMainBranch("/p", "main", 1, io);
    expect(seen).toHaveLength(1);
    expect(seen[0]!.env).toEqual({ PATH: "/nur/test", HOME: "/home/test", GIT_TERMINAL_PROMPT: "0" });
  });

  it("ServiceSupervisor reicht die Umgebung des I/O plus Eigentums- und Port-Marker an den Spawn", async () => {
    const spawns: Array<Parameters<WorkspaceIo["spawnDetached"]>[2]> = [];
    const rows: ServiceRowRepository = { list: () => [], persist: () => undefined, setState: () => undefined };
    const store: WorkspaceBlobStore = { writeBlob: async () => ({ hash: "h", bytes: 0, path: "blobs/h" }) };
    const io: WorkspaceIo = {
      ...createNodeWorkspaceIo(env),
      allocateLoopbackPort: async () => 4711,
      isLoopbackFree: async () => true,
      mkdir: async () => undefined,
      openAppend: async () => null,
      processAlive: () => false,
      spawnDetached: (_file, _args, opts) => {
        spawns.push(opts);
        return { pid: 4242, unref: () => undefined };
      },
    };
    const supervisor = new ServiceSupervisor(rows, store, "/p", io);
    const result = await supervisor.startAll({
      sessionId: "s1",
      worktreePath: "/p/wt",
      manifest: { schemaVersion: 1, services: [{ id: "web", argv: ["node", "-e", "0"], readiness: { path: "/" } }] },
      manifestHash: "h",
      emit: async () => undefined,
    });
    expect(spawns).toHaveLength(1);
    expect(spawns[0]!.env).toEqual({ PATH: "/nur/test", HOME: "/home/test", [WORKSPACE_OWNERSHIP_ENV]: "s1", [WORKSPACE_SERVICE_PORT_ENV]: "4711" });
    expect(result.outcomes[0]).toMatchObject({ ok: false, failure: { kind: "exit" } });
  });
});
