import { describe, expect, it, vi } from "vitest";
import { h } from "preact";
import { replyDraft } from "../../src/app/wire-code.ts";
import { createVaultFeature } from "../../src/features/vault/index.ts";
import type { VaultClient } from "../../src/features/vault/application/ports.ts";
import { createCodeFeature } from "../../src/features/code/index.ts";
import { createDiscoveryFeature } from "../../src/features/discovery/index.ts";
import type { DiscoveryClient } from "../../src/features/discovery/application/ports.ts";
import { createForgeFeature } from "../../src/features/forge/index.ts";
import type { ForgeApiPort } from "../../src/features/forge/application/ports.ts";
import { createBrowserFeature } from "../../src/features/browser/index.ts";
import type { BrowserClient } from "../../src/features/browser/application/ports.ts";
import { createSwarmFeature } from "../../src/features/swarm/index.ts";
import type { SwarmApiPort } from "../../src/features/swarm/application/ports.ts";
import { sessionDisplay } from "../../src/features/session/domain/display-state.ts";
import { createCommandsFeature } from "../../src/features/commands/index.ts";
import type { CommandsClient, CommandsShell } from "../../src/features/commands/application/ports.ts";
import { createApprovalsFeature } from "../../src/features/approvals/index.ts";
import type { ApprovalsClient } from "../../src/features/approvals/application/ports.ts";

function fakeApi(): VaultClient {
  return {
    state: async () => ({ configured: false, root: null, label: null }),
    browse: async () => ({ path: "", parent: null, roots: [], dirs: [] }),
    setRoot: async () => ({ configured: true, root: "/tmp", label: "tmp" }),
    files: async () => ({ files: [], truncated: false }),
    create: async () => ({ path: "a.md", bytes: 0, modifiedAt: "2026-01-01T00:00:00.000Z", editable: true }),
    read: async () => ({ path: "a.md", text: "", revision: "1", bytes: 0 }),
    save: async () => ({ path: "a.md", text: "", revision: "2", bytes: 0 }),
    fileMeta: async () => ({ family: "text" }) as Awaited<ReturnType<VaultClient["fileMeta"]>>,
  };
}

function fakeDiscoveryApi(): DiscoveryClient {
  return {
    adapters: async () => [],
    discovery: async () => ({ items: [], nextCursor: null }),
    session: async () => {
      throw new Error("unused");
    },
    createSession: async () => {
      throw new Error("unused");
    },
  };
}

describe("P101 T101.11/T101.15 feature frames", () => {
  it("vault frame openContent and api are injectable", () => {
    const seen: unknown[] = [];
    const api = fakeApi();
    const { frame } = createVaultFeature({
      openContent: (ref) => {
        seen.push(ref);
        return true;
      },
      openPopout: async () => "opened",
      api,
      hashes: {
        pageVault: () => "#/notizen",
        vaultFile: (p) => `#/notizen/datei/${p}`,
        vaultKnowledge: () => "#/notizen/wissen",
      },
      renderFileViewer: () => h("div", { "data-testid": "viewer" }),
      renderKnowledge: () => h("div", { "data-testid": "knowledge" }),
      copyText: async () => true,
    });
    expect(frame.openContent({ sessionId: "", content: { kind: "search" } })).toBe(true);
    expect(seen).toEqual([{ sessionId: "", content: { kind: "search" } }]);
    expect(frame.api).toBe(api);
  });

  it("code frame openContent is injectable", () => {
    const code = createCodeFeature({
      api: {
        forHost: () => ({
          codeSearch: async () => ({ identity: { kind: "session", sessionId: null, root: "", branch: null, head: null, base: null }, engine: "ripgrep", matches: [], truncated: false }),
          codeFile: async () => {
            throw new Error("unused");
          },
          sessionActions: async () => ({ actions: [], runs: [] }),
          runAction: async () => {
            throw new Error("unused");
          },
          stopAction: async () => {
            throw new Error("unused");
          },
        }),
      },
      shell: {
        codeHash: () => "#",
        sessionHash: () => "#",
        registerField: () => () => undefined,
        touchField: () => undefined,
        openBrowser: () => undefined,
        replyDraft: () => "",
      },
      openContent: () => false,
    });
    expect(code.frame.openContent({ sessionId: "s1", content: { kind: "session", tab: "code" } })).toBe(false);
  });

  it("discovery api and copy are injectable", () => {
    const api = fakeDiscoveryApi();
    const copy = { copyId: async () => true };
    const discovery = createDiscoveryFeature({ api, copy });
    expect(discovery.frame.api).toBe(api);
    expect(discovery.frame.copy).toBe(copy);
  });

  it("forge api and shell are injectable", () => {
    const api: ForgeApiPort = {
      forHost: () => ({
        forgeOverview: async () => {
          throw new Error("unused");
        },
        forgeLink: async () => {
          throw new Error("unused");
        },
        forgeUnlink: async () => {
          throw new Error("unused");
        },
        forgeJobs: async () => {
          throw new Error("unused");
        },
        forgeThreads: async () => {
          throw new Error("unused");
        },
        forgeTrace: async () => {
          throw new Error("unused");
        },
        forgeIssues: async () => {
          throw new Error("unused");
        },
        forgeFeedbackPreview: async () => {
          throw new Error("unused");
        },
        forgeFeedbackSend: async () => {
          throw new Error("unused");
        },
        forgeMrPlan: async () => {
          throw new Error("unused");
        },
        forgeMrCreate: async () => {
          throw new Error("unused");
        },
        forgeOperations: async () => {
          throw new Error("unused");
        },
        createSession: async () => {
          throw new Error("unused");
        },
      }),
    };
    const shell = {
      sessionHash: () => "#/forge",
      addSource: () => undefined,
    };
    const forge = createForgeFeature({ api, shell });
    expect(forge.frame.api).toBe(api);
    expect(forge.frame.shell).toBe(shell);
  });

  it("browser api and popout are injectable", async () => {
    const api = {
      browserStatus: async () => {
        throw new Error("unused");
      },
    } as unknown as BrowserClient;
    const seen: unknown[] = [];
    const browser = createBrowserFeature({
      api,
      shell: {
        browserHash: () => "#",
        onLayerOpen: () => () => undefined,
        addSource: () => undefined,
        pinPhoneWindow: () => undefined,
      },
      openContent: () => true,
      openPopout: async (target) => {
        seen.push(target);
        return "opened";
      },
      getHubStatus: () => ({ sessions: [] }),
      subscribeHubStatus: () => () => undefined,
    });
    expect(browser.frame.api).toBe(api);
    await expect(browser.frame.openPopout({ kind: "browser", sessionId: "s1" })).resolves.toBe("opened");
    expect(seen).toEqual([{ kind: "browser", sessionId: "s1" }]);
  });

  it("swarm api and shell are injectable", () => {
    const api: SwarmApiPort = {
      forHost: () => ({
        swarmsScope: "/api/swarms",
        swarmList: async () => [],
        swarmStart: async () => {
          throw new Error("unused");
        },
        swarmAnswer: async () => {
          throw new Error("unused");
        },
        swarmCancel: async () => {
          throw new Error("unused");
        },
        swarmArchive: async () => {
          throw new Error("unused");
        },
        swarmDelete: async () => undefined,
        adapters: async () => [],
        projects: async () => ({ projects: [] }),
      }),
    };
    const cache = {
      key: async () => "k",
      read: () => null,
      write: () => undefined,
    };
    const shell = { sessionHash: () => "#/session" };
    const swarm = createSwarmFeature({ api, cache, shell, display: sessionDisplay });
    expect(swarm.frame.api).toBe(api);
    expect(swarm.frame.shell).toBe(shell);
    expect(swarm.frame.display).toBe(sessionDisplay);
  });

  it("commands api and shell are injectable", () => {
    const api: CommandsClient = {
      fleetSessions: async () => [],
      sessions: async () => [],
      projects: async () => ({ projects: [] }),
      commandPlan: async () => {
        throw new Error("unused");
      },
      commandExecute: async () => {
        throw new Error("unused");
      },
      commandTransform: async () => {
        throw new Error("unused");
      },
    };
    const shell: CommandsShell = {
      pageHash: () => "#/",
      sessionHash: () => "#/s",
      remoteHost: () => null,
      commandContext: () => ({}),
      currentField: () => null,
      field: () => undefined,
      getHere: () => ({ sessionId: null, hostId: null }),
      sourcesOf: () => [],
      jumpToSource: () => undefined,
      subscribeSources: () => () => undefined,
      readStatusNote: () => "",
      requestOpenStatusNote: () => undefined,
      subscribeStatusNotes: () => () => undefined,
      registerShortcut: () => () => undefined,
      preselectProject: () => undefined,
      openContent: () => false,
      setOverviewFilter: () => undefined,
      requestCodeSearch: () => undefined,
    };
    const commands = createCommandsFeature({ api, shell });
    expect(commands.frame.api).toBe(api);
    expect(commands.frame.shell).toBe(shell);
  });

  it("approvals api is injectable", () => {
    const api: ApprovalsClient = {
      approvals: async () => [],
      decideApproval: async () => {
        throw new Error("unused");
      },
      webauthnAssertOptions: async () => ({}),
      decideApprovalBiometric: async () => {
        throw new Error("unused");
      },
    };
    const tts = {
      ttsStatus: async () => ({ available: false }),
      clipToTtsCap: (text: string) => ({ text, truncated: false }),
      ttsPlayer: {
        speak: async () => ({ stop: () => undefined, ended: Promise.resolve("finished" as const) }),
        stop: () => undefined,
      },
    };
    const approvals = createApprovalsFeature({ api, tts, onPendingChange: () => () => undefined });
    expect(approvals.frame.api).toBe(api);
  });
});

/** T112.146: der lokale Antwort-Entwurf wird unter dem Schluessel der Session gelesen (draft.ts: `ancientvoid.draft.local.<id>`). */
describe("replyDraft (T112.146)", () => {
  const store = new Map<string, string>();
  it("liefert den gespeicherten Entwurf nur fuer die eigene Session", () => {
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    });
    store.set("ancientvoid.draft.local.s1", JSON.stringify({ text: " eigener Entwurf " }));
    store.set("ancientvoid.draft.local.s3", "{ kaputt");
    expect(replyDraft("s1")).toBe(" eigener Entwurf ");
    expect(replyDraft("s2")).toBe("");
    expect(replyDraft("s3")).toBe("");
  });
});
