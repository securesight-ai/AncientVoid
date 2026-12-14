import { describe, expect, it } from "vitest";
import { h } from "preact";
import { openWorkspaceContent, vaultApi, wireVaultFrame } from "../../src/features/vault/application/frame.ts";
import type { VaultClient } from "../../src/features/vault/application/ports.ts";
import { createCodeFeature } from "../../src/features/code/index.ts";
import { openWorkspaceContent as openCodeContent } from "../../src/features/code/application/frame.ts";
import { createDiscoveryFeature } from "../../src/features/discovery/index.ts";
import { discoveryApi, discoveryCopy } from "../../src/features/discovery/application/frame.ts";
import type { DiscoveryClient } from "../../src/features/discovery/application/ports.ts";
import { createBrowserFeature } from "../../src/features/browser/index.ts";
import { browserApi, openPopout as openBrowserPopout } from "../../src/features/browser/application/frame.ts";
import type { BrowserClient } from "../../src/features/browser/application/ports.ts";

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
    wireVaultFrame({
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
    expect(openWorkspaceContent({ sessionId: "", content: { kind: "search" } })).toBe(true);
    expect(seen).toEqual([{ sessionId: "", content: { kind: "search" } }]);
    expect(vaultApi()).toBe(api);
  });

  it("code frame openContent is injectable", () => {
    createCodeFeature({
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
      },
      openContent: () => false,
    });
    expect(openCodeContent({ sessionId: "s1", content: { kind: "session", tab: "code" } })).toBe(false);
  });

  it("discovery api and copy are injectable", () => {
    const api = fakeDiscoveryApi();
    const copy = { copyId: async () => true };
    createDiscoveryFeature({ api, copy });
    expect(discoveryApi()).toBe(api);
    expect(discoveryCopy()).toBe(copy);
  });

  it("browser api and popout are injectable", async () => {
    const api = {
      browserStatus: async () => {
        throw new Error("unused");
      },
    } as unknown as BrowserClient;
    const seen: unknown[] = [];
    createBrowserFeature({
      api,
      shell: {
        browserHash: () => "#",
        onLayerOpen: () => () => undefined,
        addSource: () => undefined,
      },
      openContent: () => true,
      openPopout: async (target) => {
        seen.push(target);
        return "opened";
      },
      getHubStatus: () => ({ sessions: [] }),
      subscribeHubStatus: () => () => undefined,
    });
    expect(browserApi()).toBe(api);
    await expect(openBrowserPopout({ kind: "browser", sessionId: "s1" })).resolves.toBe("opened");
    expect(seen).toEqual([{ kind: "browser", sessionId: "s1" }]);
  });
});
