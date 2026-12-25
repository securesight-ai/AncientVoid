// EPIC-P124 T124.5: die Karte eines Zugangsvorschlags im Chat. Vnodes ausführen wie access-notice.test.tsx,
// der Zustand der Karte aber echt: die Hook-Attrappe führt useState je Aufruf-Zähler.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLanguageSetting } from "../../../src/shared/i18n/index.ts";
import type { NormalizedEvent } from "../../../src/shared/session/ws.ts";

const frame = vi.hoisted(() => ({ current: null as unknown }));
const slots = vi.hoisted(() => ({ list: [] as unknown[], index: 0 }));

vi.mock("preact/hooks", () => ({
  useContext: () => frame.current,
  useEffect: () => undefined,
  useRef: <T,>(v: T) => ({ current: v }),
  useState: <T,>(v: T) => {
    const i = slots.index++;
    if (!(i in slots.list)) slots.list[i] = v;
    return [slots.list[i] as T, (next: T | ((old: T) => T)) => void (slots.list[i] = typeof next === "function" ? (next as (old: T) => T)(slots.list[i] as T) : next)] as const;
  },
  useLayoutEffect: () => undefined,
  useCallback: <T,>(v: T) => v,
  useMemo: <T,>(v: () => T) => v(),
}));

const { AccessProposalCard, accessProposalOf, endsProposal } = await import("../../../src/features/session/presentation/AccessProposalCard.tsx");

type Node = { type?: unknown; props?: Record<string, unknown> } | null | undefined;

function walk(node: unknown, into: Node[] = []): Node[] {
  if (!node || typeof node !== "object") return into;
  const n = node as Node;
  into.push(n);
  const children = n?.props?.children;
  for (const child of Array.isArray(children) ? children : children != null ? [children] : []) {
    const fn = (child as Node)?.type;
    const props = (child as Node)?.props;
    walk(typeof fn === "function" && props ? fn(props) : child, into);
  }
  return into;
}

/** Alles sichtbare Text einer Karte, Reihenfolge wie gerendert. */
function textOf(node: unknown): string {
  const n = node as Node;
  if (n == null || typeof n === "boolean") return "";
  if (typeof n === "object" && "props" in n) return textOf(n.props.children);
  if (Array.isArray(n)) return n.map(textOf).join("");
  return String(n);
}

const CARD = {
  proposalId: "5c1d7a2e-9b3a-4a51-8f6e-0d2a3b4c5d6e",
  name: "github-api",
  target: "https://api.github.com",
  paths: ["/home/nya/projekt/.env", "/etc/github/token"],
  header: "authorization",
  template: "Bearer {secret}",
  reason: "Liest Issues für den Bericht.",
};

function event(seq: number, payload: Record<string, unknown>): NormalizedEvent {
  return { seq, ts: "2026-12-25T10:00:00.000Z", sessionId: "s", type: "system", summary: "Vorschlag", payload, blobRef: null };
}

const proposalEvent = (seq: number, over: Partial<typeof CARD> = {}) => event(seq, { kind: "access.proposal", ...CARD, ...over });

function mount(frameValue: unknown, ev: NormalizedEvent = proposalEvent(9), over: Partial<typeof CARD> = {}) {
  slots.index = 0;
  frame.current = frameValue;
  return walk(AccessProposalCard({ event: ev, card: { ...CARD, ...over }, time: "10:00" }));
}

function button(nodes: Node[], label: string): Node {
  const found = nodes.find((n) => n?.type === "button" && textOf(n).includes(label));
  if (!found) throw new Error(`Kein Knopf „${label}“`);
  return found;
}

async function tap(node: Node): Promise<void> {
  await (node.props!.onClick as () => void | Promise<void>)();
}

function fakeStorage() {
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
}

beforeEach(() => {
  fakeStorage();
  slots.list = [];
});
afterEach(() => vi.unstubAllGlobals());

describe("accessProposalOf", () => {
  it("liefert die Kartendaten nur für ein wohlgeformtes access.proposal", () => {
    expect(accessProposalOf(proposalEvent(1))).toEqual(CARD);
    expect(accessProposalOf(event(1, { kind: "access.proposal.result", ...CARD }))).toBeNull();
    expect(accessProposalOf({ ...proposalEvent(1), type: "assistant" })).toBeNull();
    expect(accessProposalOf(proposalEvent(1, { paths: "/nur/ein" as never }))).toBeNull();
    expect(accessProposalOf(proposalEvent(1, { reason: undefined as never }))).toBeNull();
  });

  it("endsProposal erkennt nur das Ergebnis desselben Vorschlags", () => {
    expect(endsProposal(event(2, { kind: "access.proposal.result", proposalId: CARD.proposalId, state: "stored", probe: null }), CARD.proposalId)).toBe(true);
    expect(endsProposal(event(2, { kind: "access.proposal.result", proposalId: "anderer", state: "stored", probe: null }), CARD.proposalId)).toBe(false);
    expect(endsProposal({ ...event(2, { kind: "access.proposal.result", proposalId: CARD.proposalId }), type: "assistant" }, CARD.proposalId)).toBe(false);
  });
});

describe("Karte eines Zugangsvorschlags", () => {
  it("zeigt Name, Ziel, alle Pfade, Kopfzeile mit Schablone und den Grund als reinen Text", () => {
    setLanguageSetting("de");
    const reason = `<img src=x onerror=alert(1)> **fett**`;
    const nodes = mount({}, proposalEvent(9), { reason });
    const root = nodes[0]!;
    expect(root.props?.class).toBe("event system access-proposal-card");
    expect(root.props?.["data-testid"]).toBe("access-proposal-card");
    expect(root.props?.["data-seq"]).toBe(9);
    const text = textOf(root);
    expect(text).toContain("Zugang anlegen");
    expect(text).toContain(CARD.name);
    expect(text).toContain(CARD.target);
    for (const path of CARD.paths) expect(text).toContain(path);
    expect(text).toContain("authorization: Bearer {secret}");
    expect(text).toContain(reason);
    expect(nodes.some((n) => n?.type === "img")).toBe(false);
    expect(nodes.some((n) => n?.type === "b" || n?.type === "em")).toBe(false);
  });

  it("„Zugang anlegen“ öffnet den Vorschlag mit seiner Kennung", async () => {
    setLanguageSetting("de");
    const open = vi.fn();
    const nodes = mount({ accessProposals: { open, reject: async () => true } });
    await tap(button(nodes, "Zugang anlegen"));
    expect(open).toHaveBeenCalledExactlyOnceWith(CARD.proposalId);
  });

  it("„Ablehnen“ verlangt den zweiten Tipp und ruft reject dann genau einmal", async () => {
    setLanguageSetting("de");
    const reject = vi.fn(async () => true);
    let nodes = mount({ accessProposals: { open: () => undefined, reject } });
    let ablehnen = button(nodes, "Ablehnen");
    expect(ablehnen.props?.["aria-pressed"]).toBe(false);
    await tap(ablehnen);
    expect(reject).not.toHaveBeenCalled();
    nodes = mount({ accessProposals: { open: () => undefined, reject } });
    ablehnen = button(nodes, "Wirklich ablehnen?");
    expect(ablehnen.props?.["aria-pressed"]).toBe(true);
    await tap(ablehnen);
    expect(reject).toHaveBeenCalledExactlyOnceWith(CARD.proposalId);
  });

  it("solange reject läuft, ist der Knopf gesperrt; ein verpasster Vorschlag zeigt den Hinweis", async () => {
    setLanguageSetting("de");
    const gate = Promise.withResolvers<boolean>();
    const reject = vi.fn(() => gate.promise);
    let nodes = mount({ accessProposals: { open: () => undefined, reject } });
    await tap(button(nodes, "Ablehnen"));
    nodes = mount({ accessProposals: { open: () => undefined, reject } });
    const running = button(nodes, "Wirklich ablehnen?").props!.onClick() as Promise<void>;
    expect(reject).toHaveBeenCalledTimes(1);
    nodes = mount({ accessProposals: { open: () => undefined, reject } });
    expect(button(nodes, "Wirklich ablehnen?").props?.disabled).toBe(true);
    expect(button(nodes, "Zugang anlegen").props?.disabled).toBe(true);
    gate.resolve(false);
    await running;
    nodes = mount({ accessProposals: { open: () => undefined, reject } });
    expect(button(nodes, "Wirklich ablehnen?").props?.disabled).toBe(false);
    expect(textOf(nodes[0])).toContain("Schon entschieden.");
  });

  it("ohne Anschluss gibt es keine Knöpfe, nur den Hinweis", () => {
    setLanguageSetting("de");
    const nodes = mount({});
    expect(nodes.some((n) => n?.type === "button")).toBe(false);
    expect(textOf(nodes[0])).toContain("Das Fenster ist in dieser App nicht eingerichtet.");
  });

  it("auf Englisch lauten Titel und Knöpfe anders", () => {
    setLanguageSetting("en");
    const text = textOf(mount({ accessProposals: { open: () => undefined, reject: async () => true } })[0]);
    expect(text).toContain("Add access");
    expect(text).toContain("Reject");
    expect(text).toContain("Target");
  });
});
