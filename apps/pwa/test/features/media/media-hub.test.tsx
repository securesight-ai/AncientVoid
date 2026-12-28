// Tier A. EPIC-P104 (ADR-0147): die reinen Bausteine des Medien-Hubs — Tab-Leiste
// aus der Registry, Embed-Karte mit Hinweis plus extern-Link (AC-P104-2),
// Capability-Gate (PM104-4), Platzhalterkarte. Vnodes ausführen wie in
// modal.test.tsx, Hooks stubben.
import { describe, expect, it, vi } from "vitest";
import { setLanguageSetting } from "../../../src/shared/i18n/index.ts";
import { MEDIA_TAB_REGISTRY } from "@ancientvoid/contracts";

vi.mock("preact/hooks", () => ({
  useEffect: () => undefined,
  useRef: <T,>(v: T) => ({ current: v }),
  useState: <T,>(v: T) => [v, () => undefined] as const,
  useLayoutEffect: () => undefined,
  useCallback: <T,>(v: T) => v,
  useMemo: <T,>(v: () => T) => v(),
  // Der Frame des Medien-Moduls (Context): die Bausteine hier brauchen seine Ports nicht.
  useContext: () => ({ media: {}, player: {}, handOver: () => undefined }),
}));

// Dynamisch: vi.mock wird gehoistet, die Imports müssen danach landen (Muster modal.test.tsx).
const { MediaTabBar } = await import("../../../src/features/media/presentation/MediaTabBar.tsx");
const { EmbedCard } = await import("../../../src/features/media/presentation/StreamingTab.tsx");
const { mediaEmbedUrl } = await import("../../../src/features/media/domain/embed-url.ts");
const { GamesTab } = await import("../../../src/features/media/presentation/GamesTab.tsx");
const { PlayerPanel } = await import("../../../src/features/media/presentation/PlayerTab.tsx");
const { PasteHistory } = await import("../../../src/features/media/presentation/YoutubeTab.tsx");
const { MiniPlayerBar } = await import("../../../src/features/media/presentation/MiniPlayer.tsx");
const { tMedia } = await import("../../../src/features/media/i18n.ts");
const { prozentZuDb, dbZuProzent } = await import("../../../src/features/media/domain/laerstaerke.ts");

type Node = { type?: unknown; props?: Record<string, unknown> } | null | undefined;

/** Komponenten-Vnodes ausführen, Kinder einsammeln (auch reine Texte). */
function walk(node: unknown, into: unknown[] = []): unknown[] {
  if (node == null) return into;
  if (Array.isArray(node)) {
    for (const child of node) walk(child, into);
    return into;
  }
  into.push(node);
  const n = node as Node;
  if (typeof n !== "object") return into;
  const children = n.props?.children;
  for (const child of Array.isArray(children) ? children : children != null ? [children] : []) {
    const fn = (child as Node)?.type;
    const props = (child as Node)?.props;
    walk(typeof fn === "function" && props ? fn(props) : child, into);
  }
  return into;
}

const texts = (node: unknown) => walk(node).flatMap((n) => (typeof n === "string" ? [n] : []));
const byProp = (node: unknown, key: string, value: unknown) => walk(node).filter((n) => (n as Node).props?.[key] === value) as { props: Record<string, unknown> }[];

describe("Mini-Player im Kopf (P104, Nutzerauftrag 04.12.)", () => {
  const handlers = (calls: string[]) => ({
    allowed: () => true,
    onToggle: () => calls.push("toggle"),
    onVolume: (delta: number) => calls.push(`vol${delta}`),
    onOpen: () => calls.push("open"),
    volumeOpen: false,
    onVolumeMenu: () => calls.push("menu"),
  });

  it("ohne Medium fehlt der Mini-Player, mit Medium stehen Titel und Zustandssymbol", () => {
    setLanguageSetting("de");
    const calls: string[] = [];
    expect(walk(MiniPlayerBar({ visible: false, playing: false, title: "", ...handlers(calls) })).length).toBe(0);
    const bar = MiniPlayerBar({ visible: true, playing: true, title: "Testtitel — Testinterpret", ...handlers(calls) });
    expect(texts(bar).join(" ")).toContain("Testtitel — Testinterpret");
    expect(texts(bar).join(" ")).toContain("⏸");
  });

  it("Schalter rufen die Handlers: pause/toggle und lauter-leiser-delta", () => {
    setLanguageSetting("de");
    const calls: string[] = [];
    const bar = MiniPlayerBar({ visible: true, playing: true, title: "x", ...handlers(calls) });
    const pause = byProp(bar, "aria-label", tMedia("media.transport_pause"))[0];
    (pause.props.onClick as (e?: unknown) => void)();
    expect(calls).toContain("toggle");
    const up = byProp(bar, "aria-label", tMedia("media.volume_up"))[0];
    (up.props.onClick as (e?: unknown) => void)();
    const down = byProp(bar, "aria-label", tMedia("media.volume_down"))[0];
    (down.props.onClick as (e?: unknown) => void)();
    expect(calls).toContain("vol5");
    expect(calls).toContain("vol-5");
  });

  it("BUG-0354: die Lautstärke-Taste schaltet das Menü mit leiser/lauter (aria-expanded); Escape und Fokuswechsel nach außen schließen es", () => {
    setLanguageSetting("de");
    const calls: string[] = [];
    const render = (volumeOpen: boolean) => MiniPlayerBar({ visible: true, playing: true, title: "x", ...handlers(calls), volumeOpen });
    (byProp(render(false), "aria-label", tMedia("media.volume"))[0].props.onClick as () => void)();
    expect(byProp(render(true), "aria-label", tMedia("media.volume"))[0].props["aria-expanded"]).toBe(true);
    const open = render(true);
    const wrapper = walk(open).find((n) => typeof n !== "string" && n.props?.class === "media-mini-volume") as unknown as {
      props: { onKeyDown: (e: { key: string }) => void; onBlur: (e: { currentTarget: { contains: (n: Node | null) => boolean }; relatedTarget: Node | null }) => void };
    };
    wrapper.props.onKeyDown({ key: "Escape" });
    wrapper.props.onBlur({ currentTarget: { contains: (n) => n !== null }, relatedTarget: null });
    wrapper.props.onBlur({ currentTarget: { contains: (n) => n !== null }, relatedTarget: {} as Node });
    expect(calls).toEqual(["menu", "menu", "menu"]);
    (byProp(open, "aria-label", tMedia("media.volume_up"))[0].props.onClick as () => void)();
    expect(calls).toEqual(["menu", "menu", "menu", "vol5"]);
  });

  it("Capability-Gate auch hier: was cliamp nicht meldet, ist disarmiert (PM104-4)", () => {
    setLanguageSetting("de");
    const calls: string[] = [];
    const bar = MiniPlayerBar({ visible: true, playing: false, title: "x", allowed: () => false, onToggle: () => calls.push("toggle"), onVolume: () => calls.push("vol"), onOpen: () => calls.push("open"), volumeOpen: false, onVolumeMenu: () => calls.push("menu") });
    const play = byProp(bar, "aria-label", tMedia("media.transport_play"))[0];
    expect(play.props.disabled).toBe(true);
    expect(byProp(bar, "aria-label", tMedia("media.volume_up"))[0].props.disabled).toBe(true);
    expect(byProp(bar, "aria-label", tMedia("media.volume"))[0].props.disabled).toBe(true);
    (play.props.onClick as (e?: unknown) => void)();
    expect(calls.length).toBe(0);
  });
});

describe("Medien-Hub: Reiter und Karten (P104)", () => {
  it("die Tab-Leiste rendert einen Reiter pro Registry-Zeile, der aktive trägt aria-selected", () => {
    setLanguageSetting("de");
    const bar = MediaTabBar({ tabs: [...MEDIA_TAB_REGISTRY], active: "player", onSelect: () => undefined });
    const tabs = byProp(bar, "role", "tab");
    expect(tabs.length).toBe(MEDIA_TAB_REGISTRY.length);
    expect(tabs.filter((n) => n.props["aria-selected"] === true).length).toBe(1);
    expect(texts(bar).join(" ")).toContain(tMedia("media.tab_player"));
    expect(texts(bar).join(" ")).toContain("YouTube");
    expect(texts(bar).join(" ")).toContain(tMedia("media.tab_games"));
  });

  it("mediaEmbedUrl (Mirror des Vertrags): Album/Track/Playlist werden Embed-Pfade, die Startseite nicht", () => {
    setLanguageSetting("de");
    expect(mediaEmbedUrl("deezer", "https://www.deezer.com/album/127189877")).toBe("https://widget.deezer.com/widget/dark/album/127189877");
    expect(mediaEmbedUrl("spotify", "https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M")).toBe("https://open.spotify.com/embed/playlist/37i9dQZF1DXcBWIGoYBM5M");
    expect(mediaEmbedUrl("deezer", "https://www.deezer.com/")).toBeNull();
    expect(mediaEmbedUrl("spotify", "https://open.spotify.com/")).toBeNull();
  });

  it("Embed-Karte ohne Embed-Fläche: Hinweis plus extern-öffnen-Link statt Leere (AC-P104-2)", () => {
    setLanguageSetting("de");
    const deezer = MEDIA_TAB_REGISTRY.find((x) => x.id === "streaming")!.embedProviders!.find((p) => p.id === "deezer")!;
    const card = EmbedCard({ provider: deezer, loaded: false });
    expect(texts(card).join(" ")).toContain(tMedia("media.embed_no_embed"));
    expect(byProp(card, "href", deezer.externalUrl).length).toBe(1);
  });

  it("Embed-Karte mit Embed-Fläche: der iframe bekommt genau den Embed-Pfad", () => {
    setLanguageSetting("de");
    const spotify = MEDIA_TAB_REGISTRY.find((x) => x.id === "streaming")!.embedProviders!.find((p) => p.id === "spotify")!;
    const card = EmbedCard({ provider: spotify, loaded: false, embedUrl: "https://open.spotify.com/embed/track/4cOdK2wGLETKBW3PvgPWqT" });
    expect(byProp(card, "src", "https://open.spotify.com/embed/track/4cOdK2wGLETKBW3PvgPWqT").length).toBe(1);
    expect(byProp(card, "href", spotify.externalUrl).length).toBe(1);
  });

  it("Games-Tab: Platzhalterkarte, kein leerer Zweig", () => {
    setLanguageSetting("de");
    expect(texts(GamesTab({})).join(" ")).toContain(tMedia("media.games_placeholder"));
  });

  it("zeigt den wechselnden Streamtitel statt des statischen Sendernamens", () => {
    const panel = PlayerPanel({ status: { status: "running", capabilities: [], device: "ok" },
      snapshot: { track: { station: "Radio", title: "Radio", stream_title: "Nova" } }, queue: [], onCall: () => undefined });
    expect(texts(panel).join(" ")).toContain("Radio — Nova");
  });

  it("PlayerPanel: was cliamp nicht meldet, wird abgeblendet und nie blind gesendet (PM104-4)", () => {
    setLanguageSetting("de");
    const panel = PlayerPanel({ status: { status: "running", capabilities: ["play", "volume"], device: "none" }, snapshot: { track: { title: "Orbit", artist: "Nova" } }, queue: [], onCall: () => undefined });
    const gated = walk(panel).filter((n) => (n as Node).props?.title === tMedia("media.not_supported")) as { props: Record<string, unknown> }[];
    expect(gated.length).toBeGreaterThan(0);
    expect(gated.every((b) => b.props["disabled"] === true)).toBe(true);
    expect(texts(panel).join(" ")).toContain(tMedia("media.no_audio_out"));
    expect(texts(panel).join(" ")).toContain("Nova — Orbit");
  });

  it("BUG-0503: der Regler spricht die Sprache des Spielers — Prozent in seinem Bereich (−50 bis +6 dB), und er zeigt die eingestellte Lautstärke", () => {
    setLanguageSetting("de");
    const rufe: unknown[] = [];
    const reglerVon = (snapshot: Record<string, unknown>) =>
      walk(PlayerPanel({ status: { status: "running", capabilities: ["volume"], device: "ok" }, snapshot, queue: [], onCall: (op: string, params?: Record<string, unknown>) => rufe.push([op, params]) })).find(
        (n) => (n as Node).props?.type === "range",
      ) as unknown as { props: { min: string; max: string; value: unknown; onChange: (e: { target: HTMLInputElement }) => void } };
    const regler = reglerVon({ volume: -22 });
    for (const stelle of ["0", "50", "100"]) regler.props.onChange({ target: { value: stelle } as HTMLInputElement });
    expect(rufe).toEqual([
      ["volume", { value: -50 }],
      ["volume", { value: -22 }],
      ["volume", { value: 6 }],
    ]);
    expect(regler.props).toMatchObject({ min: "0", max: "100", value: 50 }); // −22 dB ist die Mitte
    // Meldet der Spieler keine Lautstärke, springt der Regler nirgendwohin.
    expect(reglerVon({}).props.value).toBeUndefined();
  });

  it("BUG-0503: die Rechung zwischen Regler und Spieler — ganzzahlig hin, auf ein Zehntel dB zurück, außerhalb wird begrenzt", () => {
    expect([0, 25, 50, 75, 100].map(prozentZuDb)).toEqual([-50, -36, -22, -8, 6]);
    expect(prozentZuDb(130)).toBe(6);
    expect(prozentZuDb(-5)).toBe(-50);
    expect(dbZuProzent(6)).toBe(100);
    expect(dbZuProzent(-50)).toBe(0);
    expect(dbZuProzent(12)).toBe(100);
    expect(dbZuProzent(undefined)).toBeNull();
    expect(dbZuProzent("laut")).toBeNull();
    // Was der Regler hinschickt, kommt als dieselbe Stellung zurück.
    for (const stelle of [0, 1, 37, 50, 99, 100]) expect(dbZuProzent(prozentZuDb(stelle)), `Stelle ${stelle}`).toBe(stelle);
  });

  it("Paste-Historie: Einträge bleiben sichtbar (K7), Fehler mit Grund", () => {
    setLanguageSetting("de");
    const view = PasteHistory({ records: [{ id: "11111111-1111-4111-8111-111111111111", url: "https://www.youtube.com/watch?v=abc", at: "2026-12-04T21:00:00.000Z", ok: false, detail: "Daemon weg" }] });
    expect(texts(view).join(" ")).toContain("https://www.youtube.com/watch?v=abc");
    expect(texts(view).join(" ")).toContain("Daemon weg");
  });
});
