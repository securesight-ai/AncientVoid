import { HubStatusDetails } from "../../../src/app/shell/HubStatusDetails.tsx";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { h, render } from "preact";
import { miniDocument, MiniNode } from "../../support/mini-dom.ts";
import { ConnectionBadge } from "../../../src/app/shell/ConnectionBadge.tsx";
import { EMPTY_HUB_STATUS, publishHubStatus, useHubStatus } from "../../../src/app/shell/hub-status.ts";

let root: MiniNode;
beforeEach(() => {
  vi.stubGlobal("document", Object.assign(miniDocument(), { documentElement: { dataset: {} } }));
  root = new MiniNode("div");
});
afterEach(() => {
  render(null, root as never);
  publishHubStatus(EMPTY_HUB_STATUS);
  vi.unstubAllGlobals();
});
const settle = (ms: number) => new Promise((r) => setTimeout(r, ms));
const attr = (n: MiniNode, name: string) => n.attributes[name] ?? (n as unknown as Record<string, unknown>)[name];

describe("Verbindungshinweis für Screenreader", () => {
  it("verbunden: keine Status-Region; die Trennung erscheint in einem schon stehenden Ansage-Bereich", async () => {
    render(h(ConnectionBadge, {}), root as never);
    await settle(80);
    expect(root.all((n) => attr(n, "role") === "status")).toEqual([]);
    const live = root.all((n) => attr(n, "aria-live") === "polite");
    expect(live).toHaveLength(1);
    expect(live[0]!.textContent).toBe("");
    publishHubStatus({ connection: "disconnected" });
    await settle(120);
    // Derselbe Knoten bekommt den Inhalt — ein neu eingehängter Bereich würde nicht zuverlässig angesagt.
    expect(root.all((n) => attr(n, "aria-live") === "polite")[0]).toBe(live[0]);
    expect(live[0]!.textContent).toMatch(/Getrennt|Disconnected/);
  });
});

describe("useHubStatus", () => {
  it("mit 0 folgt die Anzeige jeder Änderung sofort: Freigaben kommen nicht hinter der Sessionliste her", async () => {
    const View = () => h("p", {}, String(useHubStatus(0).pendingApprovals));
    render(h(View, {}), root as never);
    await settle(60);
    publishHubStatus({ loaded: true });
    publishHubStatus({ pendingApprovals: 2 });
    await settle(5);
    expect(root.textContent).toBe("2");
  });
});

it("BUG-0519: Einzahl der Fehler und Mehrzahl der Freigaben auf Englisch", () => {
  vi.stubGlobal("localStorage", { getItem: () => "en" });
  publishHubStatus({ pendingApprovals: 9, sessions: [{ status: "error" } as never] });
  render(h(HubStatusDetails, { focused: null, onOpenApprovals: vi.fn(), onOpenStatus: vi.fn() }), root as never);
  expect(root.textContent).toContain("1 error ·");
  expect(root.textContent).toContain("9 Approvals open");
});
