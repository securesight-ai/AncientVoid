import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { h, options, render } from "preact";
import type { AccessProposalRecord, AccessState } from "@ancientvoid/contracts";
import { setLanguageSetting } from "../../../src/shared/i18n/index.ts";
import { MiniNode, miniDocument } from "../../support/mini-dom.ts";
import type { AccessClient, AccessProposalTarget, AccessWindow } from "../../../src/features/access/application/ports.ts";
import { READY, ENTRY, ID, record, stateWith } from "./proposal-fixture.ts";

/** EPIC-P124 T124.5, ADR-0200: Formular im Rahmen, Fenster nur auf Wunsch. Der Wert bleibt beim Vermittler. */

vi.mock("../../../src/shared/ui/overlay-focus.ts", () => ({ useOverlayFocus: () => ({ ref: { current: null } }) }));

// Das Mini-DOM malt nicht: Effekte laufen über diesen Takt (Muster stand-cards.test.ts).
(options as { requestAnimationFrame?: (run: () => void) => void }).requestAnimationFrame = (run) => void setTimeout(run, 0);

// Statisch geht nicht: vi.mock wird gehoistet, der Import muss danach landen (Muster sheet.test.tsx).
const { createAccessFeature } = await import("../../../src/features/access/index.ts");
const { AccessProposalDialog } = await import("../../../src/features/access/presentation/AccessProposalDialog.tsx");
const { AccessSettings } = await import("../../../src/features/access/presentation/AccessSettings.tsx");

// Takte statt Frist: die Kette aus Effekt, Antwort und Zeichnen sind 0-ms-Timer — 15 ms reichten unter Last nicht.
const settle = async (): Promise<void> => { for (let turn = 0; turn < 30; turn++) await new Promise((resolve) => setTimeout(resolve, 0)); };
const text = (node: MiniNode): string => node.textContent;
const byTestId = (root: MiniNode, id: string): MiniNode[] => root.all((n: MiniNode) => n.attributes["data-testid"] === id);
const status = (root: MiniNode): string[] => byTestId(root, "access-proposal-status").map(text);
const button = (root: MiniNode, label: string): MiniNode | undefined => root.all((n: MiniNode) => n.localName === "button").find((n) => n.textContent.trim() === label);

type Listener = (event: unknown) => void;

interface Rig {
  popup(): AccessWindow | null;
  calls: string[];
  root: MiniNode;
  feature: ReturnType<typeof createAccessFeature>;
  set(next: { state?: AccessState | null; proposals?: AccessProposalRecord[] }): void;
}

function rig(start: { state: AccessState | null; proposals: AccessProposalRecord[] }, openWindow: (url: string) => AccessWindow | null): Rig {
  let current = start;
  const calls: string[] = [];
  const api: AccessClient = {
    accessState: async () => ({ data: current.state, cachedAt: null }),
    accessInventory: async () => ({ data: { baselineAt: null, lastRunAt: null, complete: true, unreadable: 0, findings: [] }, cachedAt: null }),
    accessScan: async () => ({ baselineAt: null, lastRunAt: null, complete: true, unreadable: 0, findings: [] }),
    accessProposals: async () => ({ data: current.proposals, cachedAt: null }),
    rejectProposal: async (id: string) => {
      calls.push(`reject ${id}`);
      const next = current.proposals.map((proposal) => (proposal.id === id ? { ...proposal, state: "rejected" as const } : proposal));
      current = { ...current, proposals: next };
      return next.find((proposal) => proposal.id === id)!;
    },
    notifications: async () => ({ items: [], lastId: 0, cachedAt: null }),
  };
  let popup: AccessWindow | null = null;
  const feature = createAccessFeature({ api, copy: { copyPath: async () => true }, shell: { sessionHash: () => "#/sessions/s1", openWindow: (url) => (popup = openWindow(url)) }, secretHold: { onSecretHold: () => () => undefined } });
  return {
    popup: () => popup,
    calls,
    feature,
    root: new MiniNode("div"),
    set(next): void {
      current = { ...current, ...next };
    },
  };
}

let listeners: Map<string, Set<Listener>>;
beforeEach(() => {
  // Die Sprache steht im Speicher der App; ohne ihn bliebe sie bei „auto“ und damit Englisch.
  const storage = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => void storage.set(key, value), removeItem: (key: string) => void storage.delete(key) });
  setLanguageSetting("de");
  listeners = new Map();
  const on = (type: string, fn: Listener): void => void listeners.set(type, new Set([...(listeners.get(type) ?? []), fn]));
  const off = (type: string, fn: Listener): void => void listeners.get(type)?.delete(fn);
  vi.stubGlobal("document", miniDocument());
  vi.stubGlobal("window", { addEventListener: on, removeEventListener: off });
  // Nicht der Anker der Zugänge: der Abschnitt würde sonst ins Sichtbare rollen wollen.
  vi.stubGlobal("location", { hash: "#/einstellungen/allgemein" });
  vi.stubGlobal("addEventListener", on);
  vi.stubGlobal("removeEventListener", off);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const message = (source: AccessWindow | null, origin: string, data: unknown): void => {
  for (const fn of listeners.get("message") ?? []) fn({ source, origin, data });
};

const openDialog = async (view: Rig, target: AccessProposalTarget): Promise<void> => {
  render(h(view.feature.Provider, {}, h(AccessProposalDialog)), view.root as never);
  await settle();
  view.feature.frame.proposalDialog.open(target);
  await settle();
};

it("AC-P124-2: der Vorschlag steht in voller Länge im Dialog, ein Tipp öffnet das Formular im eigenen Fenster", async () => {
  const opened: string[] = [];
  const view = rig({ state: READY, proposals: [record()] }, (url) => {
    opened.push(url);
    return { closed: false, close: () => void opened.push("closed") };
  });
  render(h(view.feature.Provider, {}, h(AccessProposalDialog)), view.root as never);
  await settle();
  expect(view.root.textContent).toBe("");

  await openDialog(view, { proposalId: ID });
  const [facts] = byTestId(view.root, "access-proposal-facts");
  expect(text(facts!)).toContain("https://api.github.com");
  expect(facts!.all((n: MiniNode) => n.localName === "code").map(text)).toEqual(["github", "https://api.github.com", "/repos", "/user", "authorization: Bearer {secret}"]);
  // Text aus unvertrauter Quelle bleibt Text: kein <b>, nichts fett.
  expect(facts!.all((n: MiniNode) => n.localName === "b")).toHaveLength(0);
  expect(text(facts!)).toContain("Issues und PRs <b>lesen</b>");
  expect(text(view.root)).not.toContain("GITHUB_TOKEN");
  expect(view.calls).toEqual([]);

  expect(opened).toEqual([]);
  expect(view.root.all((node) => node.localName === "iframe")).toHaveLength(1);
  button(view.root, "Im Browser öffnen")!.fire("click");
  await settle();
  expect(opened[0]!.startsWith(`${ENTRY}/#p=`)).toBe(true);
  expect(status(view.root)).toEqual(["Das Formular ist im eigenen Fenster geöffnet. Prüfe dort Ziel und Pfade und füge den Schlüssel ein. Das Ergebnis der Probe erscheint hier."]);
  expect(button(view.root, "Formular erneut öffnen")).toBeTruthy();
});

it("nur die Meldung genau dieser Origin zählt; hat der Hub die Regel noch nicht gesehen, bleibt es dabei sichtbar", async () => {
  const opened: string[] = [];
  const view = rig({ state: READY, proposals: [record()] }, (url) => {
    opened.push(url);
    return { closed: false, close: () => void opened.push("closed") };
  });
  await openDialog(view, { proposalId: ID });
  button(view.root, "Im Browser öffnen")!.fire("click");
  await settle();

  // Auch eine andere Quelle derselben Origin darf keine Ablage melden.
  message({ closed: false, close: () => undefined }, ENTRY, { source: "av-entry", type: "access.stored", name: "github" });
  message(view.popup(), "https://boese.example", { source: "av-entry", type: "access.stored", name: "github" });
  message(view.popup(), ENTRY, { source: "av-entry", type: "access.deleted" });
  await settle();
  expect(status(view.root)[0]).toContain("im eigenen Fenster geöffnet");

  // Das Formular hat gespeichert, der Hub führt die Regel noch nicht: der Dialog sagt es.
  message(view.popup(), ENTRY, { source: "av-entry", type: "access.stored", name: "github" });
  await settle();
  expect(status(view.root)).toEqual(["Gespeichert, aber der Hub hat es noch nicht gesehen. Prüfe später unter Zugänge."]);
  expect(opened).not.toContain("closed");
});

it("die Probe beendet den Vorschlag: bestanden oder gescheitert steht da, das Fenster schließt", async () => {
  for (const [probe, expected] of [
    [{ ok: true, detail: "HTTP 200" }, "Zugang github ist angelegt. Die Probe bestand (HTTP 200)."],
    [{ ok: false, detail: "HTTP 404" }, "Zugang github ist angelegt, aber die Probe scheiterte: HTTP 404"],
  ] as const) {
    const opened: string[] = [];
    const view = rig({ state: READY, proposals: [record()] }, () => ({ closed: false, close: () => void opened.push("closed") }));
    await openDialog(view, { proposalId: ID });
    button(view.root, "Im Browser öffnen")!.fire("click");
    await settle();
    // Die Person hat gespeichert; bei der nächsten Frage an den Hub steht die Probe.
    view.set({ proposals: [record({ state: "stored", probe: { ...probe } })] });
    message(view.popup(), ENTRY, { source: "av-entry", type: "access.stored", name: "github" });
    await settle();
    expect(status(view.root)).toEqual([expected]);
    expect(opened).toEqual(["closed"]);
    // Ablage: das Formular wird nicht mehr angeboten — es würde den Namen nur ablehnen.
    expect(button(view.root, "Im Browser öffnen")).toBeUndefined();
    expect(button(view.root, "Ablehnen")).toBeUndefined();
  }
});

it("Ablehnen geht an den Hub und steht danach da; was das Fenster nicht aufmacht, sagt warum", async () => {
  const view = rig({ state: READY, proposals: [record()] }, () => null);
  await openDialog(view, { proposalId: ID });
  button(view.root, "Im Browser öffnen")!.fire("click");
  await settle();
  expect(status(view.root)).toEqual(["Der Browser hat das Fenster blockiert. Erlaube dieser App Popups und öffne es erneut."]);

  button(view.root, "Ablehnen")!.fire("click");
  await settle();
  expect(view.calls).toEqual([`reject ${ID}`]);
  expect(status(view.root).some((said) => said === "Abgelehnt: github → https://api.github.com")).toBe(true);
  expect(button(view.root, "Ablehnen")).toBeUndefined();
});

it("AC-P124-5: ohne Eingabe-Origin bleibt der Editor-Weg, bei einer stillen steht, was zu prüfen ist — kein Formular", async () => {
  const opened: string[] = [];
  const missing = rig({ state: stateWith("none"), proposals: [] }, (url) => {
    opened.push(url);
    return null;
  });
  await openDialog(missing, { proposalId: ID });
  const missingText = text(missing.root);
  expect(missingText).toContain("Der Hub kennt diesen Vorschlag nicht mehr.");
  expect(missingText).toContain("Die Eingabe-Origin ist nicht eingerichtet.");
  expect(missingText).toContain("install.sh --user <Konto> --entry <host:port> --hub <Adresse der PWA>");
  expect(missingText).toContain("sudo av-zugang-edit secrets");
  expect(button(missing.root, "Im Browser öffnen")).toBeUndefined();

  const silent = rig({ state: stateWith({ entry: { origin: ENTRY, ready: false } }), proposals: [record()] }, () => null);
  await openDialog(silent, { proposalId: ID });
  const silentText = text(silent.root);
  expect(silentText).toContain(`Die Eingabe-Origin ist eingerichtet, antwortet aber nicht: ${ENTRY}`);
  expect(silentText).toContain("systemctl status ancientvoid-enrollment.service");
  expect(button(silent.root, "Im Browser öffnen")).toBeUndefined();
  expect(opened).toEqual([]);
});

it.each([
  [{ blank: true }, "", "Ohne Vorschlag: Das Formular öffnet leer."],
  [{ notice: "EXAMPLE_TOKEN", access: "api" }, "#secret=EXAMPLE_TOKEN", "EXAMPLE_TOKEN"],
] as const)("ohne Ziel: nur Namensvorschlag im Fragment und keine erfundene Probe (%s)", async (target, fragment, hint) => {
  const opened: string[] = [];
  const view = rig({ state: READY, proposals: [] }, (url) => {
    opened.push(url);
    return { closed: false, close: () => undefined };
  });
  await openDialog(view, target);
  expect(text(view.root)).toContain(hint);
  expect(byTestId(view.root, "access-proposal-facts")).toHaveLength(0);
  button(view.root, "Im Browser öffnen")!.fire("click");
  await settle();
  expect(opened).toEqual([`${ENTRY}/${fragment}`]);
  message(view.popup(), ENTRY, { source: "av-entry", type: "access.stored", name: "example" });
  await settle();
  expect(text(view.root)).toContain("Gespeichert");
});

it("Einstellungen → Zugänge: Zustand der Eingabe-Origin, offene und entschiedene Vorschläge, ein Tipp zeigt den Vorschlag", async () => {
  const view = rig(
    {
      state: READY,
      proposals: [
        record(),
        record({ id: "11111111-1111-4111-8111-111111111111", name: "gitlab", target: "https://gitlab.com", state: "rejected", probe: null }),
        record({ id: "22222222-2222-4222-8222-222222222222", name: "openai", target: "https://api.openai.com", state: "stored", probe: { ok: true, detail: "HTTP 200" } }),
      ],
    },
    () => null,
  );
  // Wie in der App: die Einstellungen und der (zunächst geschlossene) Dialog in demselben Frame.
  render(h(view.feature.Provider, {}, h(AccessSettings), h(AccessProposalDialog)), view.root as never);
  await settle();
  const [block] = byTestId(view.root, "access-entry");
  const shown = text(block!);
  expect(shown).toContain("Einen neuen API-Zugang legst du im Chat an");
  expect(shown).toContain("Offene Vorschläge");
  expect(shown).toContain("github → https://api.github.com");
  expect(shown).toContain("3-mal gemeldet");
  expect(shown).toContain("Kürzlich entschieden");
  expect(shown).toContain("gitlab → https://gitlab.com");
  expect(shown).toContain("abgelehnt");
  expect(shown).toContain("openai → https://api.openai.com");
  expect(shown).toContain("angelegt, Probe bestanden");
  // „Anzeigen“ beim offenen Vorschlag öffnet den Dialog mit seinen Fakten.
  block!.all((n: MiniNode) => n.localName === "button" && n.textContent.trim() === "Anzeigen")[0]!.fire("click");
  await settle();
  const [facts] = byTestId(view.root, "access-proposal-facts");
  expect(text(facts!)).toContain("https://api.github.com");
  expect(button(view.root, "Ablehnen")).toBeTruthy();
});

it("schließt die Person das Fenster von Hand, steht da, dass nichts angelegt wurde — und das Formular lässt sich erneut öffnen", async () => {
  vi.useFakeTimers();
  let closed = false;
  const view = rig({ state: READY, proposals: [record()] }, () => ({ get closed() { return closed; }, close: () => undefined }));
  const tick = async (ms: number): Promise<void> => vi.advanceTimersByTimeAsync(ms);
  render(h(view.feature.Provider, {}, h(AccessProposalDialog)), view.root as never);
  await tick(20);
  view.feature.frame.proposalDialog.open({ proposalId: ID });
  await tick(20);
  button(view.root, "Im Browser öffnen")!.fire("click");
  await tick(20);
  expect(status(view.root)[0]).toContain("im eigenen Fenster geöffnet");
  // Der Takt, der nach dem Fenster sieht, läuft alle halbe Sekunde.
  await tick(400);
  expect(status(view.root)[0]).toContain("im eigenen Fenster geöffnet");
  closed = true;
  await tick(300);
  expect(status(view.root)).toEqual(["Das Fenster wurde geschlossen, ohne dass etwas angelegt wurde."]);
  expect(button(view.root, "Im Browser öffnen")).toBeTruthy();
  expect(button(view.root, "Ablehnen")).toBeTruthy();
});

it.each([
  ["PRIVATE_KEY", "ssh", "keys/"],
  ["SSH_PASSWORD", "ssh", "known_hosts"],
  ["SUDO_PASSWORD", "sudo", "systemctl"],
  ["DATABASE_PASSWORD", "database", "PostgreSQL"],
] as const)("Hinweis %s bietet einen passenden lokalen Vorschlag", async (notice, access, hint) => {
  const view = rig({ state: READY, proposals: [] }, () => null);
  await openDialog(view, { notice, access });
  expect(text(view.root)).toContain(hint);
  expect(text(view.root)).toContain("sudo av-zugang-edit rules");
  expect(button(view.root, "Im Browser öffnen")).toBeUndefined();
});
