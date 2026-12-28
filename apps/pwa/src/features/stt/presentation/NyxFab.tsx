import { t } from "../../../shared/i18n/index.ts";
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { clampFabPos, fabBreakpoint, hasStoredFabPos, initialFabPos, isKeyboardResize, loadFabPos, onUiZoomChange, saveFabPos, stableFrame, uiZoom, type FabPos } from "./fab-position.ts";
import { useFabClearance } from "./use-fab-clearance.ts";
import { useSttFrame } from "../application/frame-context.ts";
import { usePushToTalk } from "../application/use-push-to-talk.ts";
import { SttModeMenu } from "./SttModeMenu.tsx";
import { tStt } from "../i18n.ts";

const DRAG_THRESHOLD = 8;
// ADR-0095: wer den Knopf **gehalten** drueckt, will die Quelle waehlen — kurzes
// Tippen nimmt weiter auf. 1500 ms (Kais Entscheidung nach dem ersten Live-Test):
// 500 ms waren zu knapp — beim normalen Diktat-Start haelt man den Daumen leicht
// laenger und landete im Menue statt in der Aufnahme.
const HALTEN_MS = 1500;

/** Halten die Tasten gerade ein Editierfeld? Nur dann kann die Bildschirmtastatur auf sein. */
const editableFocused = (): boolean => {
  const el = document.activeElement;
  if (!(el instanceof HTMLElement)) return false;
  return el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable;
};

/** Sprite aus app injiziert — kein Feature→nyx (T112.77). */
export type NyxFabSprite = (props: { state: "question" | "quiet"; size?: number }) => ComponentChildren;

/** Globaler Nyx-FAB: Speech-to-Text in die fokussierte Eingabe (+ Zwischenablage). */
export function NyxFab({ renderSprite }: { renderSprite: NyxFabSprite }) {
  const sttFrame = useSttFrame();
  const stt = usePushToTalk();
  const [bp, setBp] = useState(() => fabBreakpoint());
  const [pos, setPos] = useState<FabPos>(initialFabPos);
  const posRef = useRef(pos);
  posRef.current = pos;
  // Stabiler Rahmen: letzte Groesse ohne Tastatur — Platzierung, Klemmen und Toast rechnen
  // gegen ihn, nicht gegen die gerade zusammengeschrumpfte sichtbare Hoehe.
  const frame = useRef(stableFrame());
  const drag = useRef<{ sx: number; sy: number; ox: number; oy: number; moved: boolean } | null>(null);
  const [dragging, setDragging] = useState(false);
  const suppressClick = useRef(false);
  const [quellenMenue, setQuellenMenue] = useState(false);
  const halten = useRef<{ timer: ReturnType<typeof setTimeout>; ausgeloest: boolean } | null>(null);
  // BUG-0199: Ausweichplatz (wenn der FAB sonst ein Bedienelement zudecken wuerde) und ob
  // er ueberhaupt nicht zeigen kann. Die Nutzerposition `pos` bleibt davon unberuehrt.
  // Der Ausweg zaehlt nur zu seiner Grundposition (BUG-0363 Nachtrag): dieser Effekt laeuft erst nach dem Farben.
  const [ausweg, setAusweg] = useState<{ base: FabPos; pos: FabPos } | null>(null);
  const [verdeckt, setVerdeckt] = useState(false);
  // Wer selbst platziert hat (gemerkt oder gerade gezogen), dem wird nichts weggeschoben —
  // ausgewichen wird nur der automatisch gewaehlten Platzierung (BUG-0199).
  const userPlaced = useRef(false);

  useEffect(() => sttFrame.paste.installFocusTracker(), []);

  useEffect(() => {
    // Ohne eigene Platzierung folgt der FAB der Dock-Oberkante (BUG-0138): beim Laden, Seitenwechsel,
    // Fenstergröße und wenn der Dock selbst wächst (Steuerzeilen kommen/gehen).
    let observed: Element | null = null;
    const place = () => {
      if (drag.current) return; // Handy: Adressleiste/Tastatur feuern resize mitten im Ziehen
      // Tastatur auf (Breite gleich, Hoehe geschrumpft, Editierfeld fokussiert, Touchgeraet):
      // der FAB bleibt stehen — der Browser bewegt fixe Elemente nicht, nur das Neuplatzieren
      // gegen die geschrumpfte Hoehe wuerde ihn springen lassen (gemessen 158 px).
      if (isKeyboardResize(frame.current, stableFrame(), { coarse: matchMedia("(pointer: coarse)").matches, editableFocused: editableFocused() })) return;
      frame.current = stableFrame();
      const { w: vw, h: vh } = frame.current;
      const next = fabBreakpoint(); // visuelle Pixel, wie die Medienabfrage des App-Layouts
      const dock = document.querySelector(".dock-stack");
      if (dock !== observed) {
        if (observed) dockObserver.unobserve(observed);
        if (dock) dockObserver.observe(dock);
        observed = dock;
      }
      const rect = dock?.getBoundingClientRect();
      // Nur ein Dock, der unten über die Breite liegt — die senkrechte Icon-Leiste am Desktop zählt nicht.
      const bottomDock = rect && rect.width / uiZoom() >= vw / 2 && rect.bottom / uiZoom() >= vh - 4;
      // Am Handy steht über dem Dock die Tastenleiste des Terminals; auch sie bleibt frei (EPIC-P128).
      const top = document.querySelector(".terminal-keys")?.getBoundingClientRect().top ?? rect?.top;
      const target = loadFabPos(next, vw, vh, bottomDock && top !== undefined ? top / uiZoom() : undefined);
      userPlaced.current = hasStoredFabPos(next);
      setBp(next);
      setPos((prev) => (prev.x === target.x && prev.y === target.y ? prev : target));
    };
    const dockObserver = new ResizeObserver(place);
    let settle: number[] = [];
    const placeSoon = () => {
      place();
      settle.forEach(clearTimeout);
      // Die Seite rendert ihren Dock erst nach Hash-Wechsel bzw. geladenen Daten.
      settle = [300, 1000, 2500].map((ms) => window.setTimeout(place, ms));
    };
    placeSoon();
    const offZoom = onUiZoomChange(placeSoon);
    window.addEventListener("resize", place);
    window.addEventListener("hashchange", placeSoon);
    return () => {
      settle.forEach(clearTimeout);
      dockObserver.disconnect();
      offZoom();
      window.removeEventListener("resize", place);
      window.removeEventListener("hashchange", placeSoon);
    };
  }, []);

  useFabClearance({ pos, posRef, frame, drag, userPlaced, setAusweg, setVerdeckt });

  const shownPos = ausweg && ausweg.base.x === pos.x && ausweg.base.y === pos.y ? ausweg.pos : pos;

  const onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    const knopf = e.currentTarget as HTMLElement;
    const zoom = uiZoom();
    knopf.setPointerCapture(e.pointerId);
    drag.current = { sx: e.clientX / zoom, sy: e.clientY / zoom, ox: posRef.current.x, oy: posRef.current.y, moved: false };
    setDragging(true);
    const timer = setTimeout(() => {
      const d = drag.current;
      if (d && d.moved) return;
      // Auf einem Gerat ohne jedes Mikro und ohne Browser-Erkennung fragt das Menue
      // nach nichts Sinnvollem. Aber: die Gerate-Faehigkeit zaehlt, nicht die gerade
      // gewaehlte Quelle — sonst sperrt eine "lokal"-Wahl bei krankem Hub den Weg zurueck.
      const { engine } = sttFrame;
      if (!engine.recordingSupported() && !engine.speechRecognitionSupported()) return;
      if (halten.current) halten.current.ausgeloest = true;
      drag.current = null;
      setDragging(false);
      setQuellenMenue(true);
    }, HALTEN_MS);
    halten.current = { timer, ausgeloest: false };
  };
  const onPointerMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const zoom = uiZoom();
    const dx = e.clientX / zoom - d.sx;
    const dy = e.clientY / zoom - d.sy;
    if (Math.abs(dx) + Math.abs(dy) > DRAG_THRESHOLD) {
      d.moved = true;
      // Wer zieht, will nicht waehlen.
      if (halten.current) {
        clearTimeout(halten.current.timer);
        halten.current = null;
      }
    }
    if (d.moved) {
      // Gegen den stabilen Rahmen klemmen: feuert die Tastatur mitten im Ziehen resize,
      // soll der Knopf nicht auf einmal in den geschrumpften Bereich rutschen.
      const next = clampFabPos({ x: d.ox + dx, y: d.oy + dy }, frame.current.w, frame.current.h);
      posRef.current = next;
      setPos(next);
    }
  };
  const onPointerUp = () => {
    const d = drag.current;
    drag.current = null;
    setDragging(false);
    const h = halten.current;
    halten.current = null;
    if (h) clearTimeout(h.timer);
    if (h?.ausgeloest) suppressClick.current = true;
    if (!d) return;
    if (d.moved) {
      suppressClick.current = true;
      const next = clampFabPos(posRef.current, frame.current.w, frame.current.h);
      posRef.current = next;
      userPlaced.current = true;
      setPos(next);
      setAusweg(null);
      setVerdeckt(false);
      saveFabPos(bp, next);
    }
  };

  const unavailable = !stt.supported;
  const onClick = () => {
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    if (unavailable) return;
    void stt.toggle();
  };

  const state = stt.active ? "question" : "quiet";
  const mmss = `${Math.floor(stt.seconds / 60)}:${String(stt.seconds % 60).padStart(2, "0")}`;
  const label = stt.recording ? "Aufnahme stoppen" : stt.listening ? "Diktat stoppen" : "Spracheingabe";

  return (
    <>
      {quellenMenue && <SttModeMenu onClose={() => setQuellenMenue(false)} />}
      <button
        type="button"
        data-nyx-fab
        data-testid="nyx-fab" data-shortcut="stt.toggle"
        data-bp={bp}
        class={`nyx-fab${dragging ? " dragging" : ""}${stt.recording ? " recording" : ""}${stt.listening ? " busy" : ""}`}
        style={{ left: `${shownPos.x}px`, top: `${shownPos.y}px` }}
        hidden={verdeckt && !stt.active}
        aria-label={label}
        aria-busy={stt.active}
        title={stt.title}
        aria-disabled={unavailable}
        aria-pressed={stt.active}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onClick={onClick}
      >
        {renderSprite({ state, size: 48 })}
        {stt.active && <span class="nyx-fab-stop" data-testid="nyx-fab-stop" aria-hidden="true">■</span>}
      </button>
      {(stt.active || stt.error || stt.info || stt.partial) && (
        <div
          class={`nyx-fab-toast${stt.active ? " live" : ""}`}
          role="status"
          aria-live="polite"
          data-testid="nyx-fab-toast"
          /* Stabiler Rahmen statt window.*: der Toast springt nicht mit der Tastatur mit. */
          style={{ left: `${Math.max(8, Math.min(shownPos.x, frame.current.w - Math.min(320, frame.current.w - 16) - 8))}px`, bottom: `${frame.current.h - shownPos.y + 12}px` }}
        >
          {stt.active && (
            <div class="nyx-fab-state" data-testid="nyx-fab-state">
              ⏹ {stt.recording ? "Aufnahme" : "Diktat"} {t("session.running")} {mmss} {tStt("stt.stops_typing")}
            </div>
          )}
          {stt.active && stt.browserPfad && <div class="dim" data-testid="nyx-fab-cloud">{tStt("stt.browser_recognition")}</div>}
          {stt.active && stt.streamNotice && <div class="dim">{stt.streamNotice}</div>}
          {stt.active && stt.restarts > 0 && <div class="dim">{tStt("stt.recognition")} {stt.restarts}{tStt("stt.restarted")}</div>}
          {stt.partial && <div class="dim">{tStt("stt.word_for_word")}</div>}
          {stt.partial && <div class="nyx-fab-words" data-testid="nyx-fab-words">{stt.partial}</div>}
          {stt.info && !stt.error && <div class="dim">{stt.info}</div>}
          {stt.error && <div class="err">{stt.error}</div>}
        </div>
      )}
    </>
  );
}
