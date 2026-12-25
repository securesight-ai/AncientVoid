// EPIC-P124 T124.5: die Chat-Zeile eines Zugangsvorschlags — die Karte statt der allgemeinen Systemzeile,
// und verschwindet hinter dem Ergebnis desselben Vorschlags.
import { afterEach, describe, expect, it, vi } from "vitest";
import { setLanguageSetting } from "../../../src/shared/i18n/index.ts";
import type { NormalizedEvent } from "../../../src/shared/session/ws.ts";

const frame = vi.hoisted(() => ({ current: null as unknown }));

vi.mock("preact/hooks", () => ({
  useContext: (ctx: { _id?: string }) => (ctx._id === "tail" ? tailModel.current : frame.current),
  useEffect: () => undefined,
  useRef: <T,>(v: T) => ({ current: v }),
  useState: <T,>(v: T) => [v, () => undefined] as const,
  useLayoutEffect: () => undefined,
  useCallback: <T,>(v: T) => v,
  useMemo: <T,>(v: () => T) => v(),
}));
// memo ist hier nur Verpackung: die Zeile direkt, ohne Preact-Laufzeit.
vi.mock("preact/compat", () => ({ memo: (c: unknown) => c, useSyncExternalStore: (_s: unknown, get: () => unknown) => get() }));
const tailModel = vi.hoisted(() => ({ current: null as unknown }));

const { SessionTailModelContext } = await import("../../../src/features/session/application/session-tail-model.ts");
SessionTailModelContext._id = "tail";
const { EventRow } = await import("../../../src/features/session/presentation/EventRow.tsx");

type Node = { type?: unknown; props?: Record<string, unknown> } | null | undefined;

function event(seq: number, payload: Record<string, unknown>): NormalizedEvent {
  return { seq, ts: "2026-12-25T10:00:00.000Z", sessionId: "s", type: "system", summary: "Ein Satz über den Vorschlag", payload, blobRef: null };
}

const PROPOSAL = {
  kind: "access.proposal",
  proposalId: "5c1d7a2e-9b3a-4a51-8f6e-0d2a3b4c5d6e",
  name: "github-api",
  target: "https://api.github.com",
  paths: ["/home/nya/projekt/.env"],
  header: "authorization",
  template: "Bearer {secret}",
  reason: "Liest Issues für den Bericht.",
};

/** Führt Komponenten aus (Zeile → Kartenkomponente → DOM-Knoten), bis ein Element oder nichts steht. */
function expand(node: unknown): Node | null | undefined {
  let current = node as Node | null | undefined;
  while (current && typeof current === "object" && typeof current.type === "function") current = current.type(current.props!) as Node;
  return current;
}

function collect(node: unknown, into: Node[] = []): Node[] {
  const n = expand(node);
  if (!n || typeof n !== "object") return into;
  into.push(n);
  const children = n.props?.children;
  for (const child of Array.isArray(children) ? children : children != null ? [children] : []) collect(child, into);
  return into;
}

const rowOf = (ev: NormalizedEvent): unknown =>
  (EventRow as unknown as (p: Record<string, unknown>) => unknown)({ event: ev, expanded: false, onToggleExpand: () => undefined, toolResult: undefined, onJump: () => undefined, sessionRef: undefined });

function render(ev: NormalizedEvent, events: readonly NormalizedEvent[] | null) {
  frame.current = { attachments: { renderChips: () => null } };
  tailModel.current = events ? { events } : null;
  const vnode = rowOf(ev);
  return { node: expand(vnode), nodes: collect(vnode) };
}

afterEach(() => vi.unstubAllGlobals());

describe("Chat-Zeile eines Zugangsvorschlags", () => {
  it("zeigt die Karte statt der allgemeinen Systemzeile", () => {
    setLanguageSetting("de");
    const { nodes } = render(event(9, PROPOSAL), []);
    expect(nodes.some((n) => n?.props?.["data-testid"] === "access-proposal-card")).toBe(true);
    expect(nodes.some((n) => n?.props?.class === "summary" && n.props?.children === "Ein Satz über den Vorschlag")).toBe(false);
  });

  it("ein Ergebnis desselben Vorschlags später im Verlauf lässt die Karte verschwinden", () => {
    const result = event(12, { kind: "access.proposal.result", proposalId: PROPOSAL.proposalId, name: PROPOSAL.name, state: "stored", probe: null });
    expect(render(event(9, PROPOSAL), [event(9, PROPOSAL), result]).node).toBeNull();
    const fremd = event(12, { kind: "access.proposal.result", proposalId: "00000000-0000-4000-8000-000000000000", name: "x", state: "rejected", probe: null });
    expect(render(event(9, PROPOSAL), [event(9, PROPOSAL), fremd]).nodes[0]).toBeTruthy();
    // das Ergebnis vor der Karte (älter geladen) zählt nicht, ohne Verlauf ebenfalls nicht
    expect(render(event(9, PROPOSAL), [event(5, { ...result.payload }), event(9, PROPOSAL)]).nodes[0]).toBeTruthy();
    expect(render(event(9, PROPOSAL), null).nodes[0]).toBeTruthy();
  });

  it("das Ergebnis und die Meldung eines schon offenen Vorschlags bleiben die allgemeine Systemzeile", () => {
    const open = event(3, { kind: "access.proposal.open", name: "github-api", target: "https://api.github.com", repeats: 2 });
    const nodes = collect(rowOf(open));
    expect(nodes.some((n) => n?.props?.["data-testid"] === "access-proposal-card")).toBe(false);
    expect(nodes.some((n) => n?.props?.class === "summary prose" && n.props?.children === "Ein Satz über den Vorschlag")).toBe(true);
  });

  it("die Meldung mit Kennung ist der Hinweis zur selben Karte: ein Knopf davor, nach dem Ergebnis nur noch der Text", () => {
    setLanguageSetting("de");
    const open = event(3, { kind: "access.proposal.open", proposalId: PROPOSAL.proposalId, name: PROPOSAL.name, target: PROPOSAL.target, repeats: 3 });
    const calls: string[] = [];
    frame.current = { attachments: { renderChips: () => null }, accessProposals: { open: (id: string) => calls.push(id) } };
    const nodesOf = (): Node[] => collect(rowOf(open));
    tailModel.current = { events: [open] };
    const before = nodesOf();
    expect(before.some((n) => n?.props?.["data-testid"] === "access-proposal-repeat")).toBe(true);
    expect(before.some((n) => n?.props?.class === "summary prose" && n.props?.children === "Ein Satz über den Vorschlag")).toBe(true);
    before.find((n) => n?.type === "button")!.props!.onClick();
    expect(calls).toEqual([PROPOSAL.proposalId]);

    const result = event(7, { kind: "access.proposal.result", proposalId: PROPOSAL.proposalId, name: PROPOSAL.name, state: "rejected", probe: null });
    tailModel.current = { events: [open, result] };
    const after = nodesOf();
    expect(after.some((n) => n?.props?.["data-testid"] === "access-proposal-repeat")).toBe(true);
    expect(after.some((n) => n?.type === "button")).toBe(false);
  });
});
