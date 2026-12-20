// Tier A. Die Zugangskarte im Chat (Nutzerauftrag über Issue #171): Zweckzeile
// und Anleitung-Knopf. Vnodes ausführen wie in modal.test.tsx, Hooks stubben.
import { afterEach, describe, expect, it, vi } from "vitest";
import { setLanguageSetting } from "../../../src/shared/i18n/index.ts";
import type { NormalizedEvent } from "../../../src/shared/session/ws.ts";

// Der Frame kommt über den Context; die Hook-Attrappe liefert ihn aus dieser Ablage.
const frame = vi.hoisted(() => ({ current: null as unknown }));

vi.mock("preact/hooks", () => ({
  useContext: () => frame.current,
  useEffect: () => undefined,
  useRef: <T,>(v: T) => ({ current: v }),
  useState: <T,>(v: T) => [v, () => undefined] as const,
  useLayoutEffect: () => undefined,
  useCallback: <T,>(v: T) => v,
  useMemo: <T,>(v: () => T) => v(),
}));

// Dynamisch: vi.mock wird gehoistet, der Import muss danach landen (Muster modal.test.tsx).
const { AccessNotice, accessNoticeOf } = await import("../../../src/features/session/presentation/AccessNotice.tsx");
// Ablage und Navigation kommen seit T112.102f über den Frame (app/ verdrahtet sie).
const { sessionDeviceStore } = await import("../../../src/features/session/infrastructure/device-store.ts");
const { pageHash } = await import("../../../src/app/route.ts");
frame.current = { device: sessionDeviceStore, openNewSession: () => void (location.hash = pageHash("new")) };

type Node = { type?: unknown; props?: Record<string, unknown> } | null | undefined;

/** Komponenten-Vnodes ausführen (AccessNotice → CopyButton → …), Kinder einsammeln. */
function walk(node: unknown, into: unknown[] = []): unknown[] {
  const n = node as Node;
  if (!n || typeof n !== "object") return into;
  into.push(n);
  const children = n.props?.children;
  for (const child of Array.isArray(children) ? children : children != null ? [children] : []) {
    const fn = (child as Node)?.type;
    const props = (child as Node)?.props;
    walk(typeof fn === "function" && props ? fn(props) : child, into);
  }
  return into;
}

function noticeEvent(payload: Record<string, unknown>): NormalizedEvent {
  return { seq: 7, ts: "2026-12-10T11:11:59.000Z", sessionId: "s", type: "system", summary: "Zugang fehlt — …", payload, blobRef: null };
}

function fakeStorage() {
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
  return store;
}

afterEach(() => vi.unstubAllGlobals());

describe("Zugangskarte: Zweckzeile und Anleitung-Knopf", () => {
  it("accessNoticeOf nimmt die Erkennungsart mit — ohne artlose Meldungen kein Zweck", () => {
    expect(accessNoticeOf(noticeEvent({ kind: "access.needed", name: "API_KEY", path: "/x/secrets.env", present: false, access: "api" }))).toMatchObject({
      kind: "access.needed",
      name: "API_KEY",
      access: "api",
    });
    expect(accessNoticeOf(noticeEvent({ kind: "access.secret_seen", name: "PW", path: "/x/secrets.env" })).access).toBeUndefined();
    expect(accessNoticeOf(noticeEvent({ kind: "sonstiges" }))).toBeNull();
  });

  it("Karte mit Art zeigt die Zweckzeile, eine ohne lässt sie weg", () => {
    fakeStorage();
    setLanguageSetting("de");
    const nodes = walk(AccessNotice({ event: noticeEvent({ kind: "access.needed", name: "API_KEY", path: "/x/secrets.env", present: false, access: "api" }), notice: { kind: "access.needed", name: "API_KEY", path: "/x/secrets.env", present: false, rule: false, access: "api" }, time: "" }));
    expect(nodes.some((n) => (n as Node)?.props?.class === "dim access-purpose" && JSON.stringify((n as Node)?.props?.children).includes("die API"))).toBe(true);

    const ohne = walk(AccessNotice({ event: noticeEvent({ kind: "access.secret_seen", name: "PW", path: "/x/secrets.env" }), notice: { kind: "access.secret_seen", name: "PW", path: "/x/secrets.env", present: false, rule: false }, time: "" }));
    expect(ohne.some((n) => (n as Node)?.props?.class === "dim access-purpose")).toBe(false);
  });

  it("der Anleitung-Knopf öffnet die neue Sitzung vorbefüllt mit dem Auftrag", () => {
    const store = fakeStorage();
    vi.stubGlobal("location", { hash: "" });
    setLanguageSetting("de");
    const nodes = walk(
      AccessNotice({ event: noticeEvent({ kind: "access.needed", name: "API_KEY", path: "/x/secrets.env", present: false, access: "api" }), notice: { kind: "access.needed", name: "API_KEY", path: "/x/secrets.env", present: false, rule: false, access: "api" }, time: "", project: "/projekt" }),
    );
    const button = nodes.find((n) => (n as Node)?.type === "button" && typeof (n as Node)?.props?.onClick === "function" && JSON.stringify((n as Node)?.props?.children).includes("Anleitung"));
    expect(button).toBeTruthy();
    const onClick = (button as Node)!.props!.onClick as (ev: { stopPropagation: () => void }) => void;
    onClick({ stopPropagation: () => undefined });
    expect(store.get("ancientvoid.newSession.prompt")).toContain("API_KEY");
    expect(store.get("ancientvoid.newSession.prompt")).toContain("/x/secrets.env");
    expect(JSON.parse(store.get("ancientvoid.newSession.last") ?? "{}").project).toBe("/projekt");
    expect((globalThis as unknown as { location: { hash: string } }).location.hash).toBe("#/neu");
  });
});
