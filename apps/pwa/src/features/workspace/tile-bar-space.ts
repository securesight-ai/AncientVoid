/**
 * Platzteilung der Kachelleiste, sobald der Mini-Player sichtbar ist (BUG-0356,
 * Nutzervotum 04.12.: er kostet keine zusätzliche Reihe). Flex allein kann das nicht:
 * Damit die Leiste ohne den Mini umbricht wie bisher, darf er beim Zeilenumbruch nicht
 * zählen — bekäme dann aber nur den Rest der Reihe. Deshalb wird hier gemessen: Der Mini
 * nimmt den freien Platz rechts der Layout-Buttons, höchstens seine natürliche Breite;
 * reicht das nicht, gibt die Tastatur-Zeile nach (Ellipsis bis weg). Für die Tasten allein
 * bleibt kein Platz: kein Mini.
 */

/** Glyph und drei Tasten des Mini-Players (gemessen 142 px) — darunter wird er nicht gezeigt. */
export const MINI_MIN = 150;
/** Messwerte sind gerundet (offsetWidth, scrollWidth): so viel bleibt am rechten Ende liegen, damit die Reihe hält. */
export const LUFT = 2;

export interface TileBarMeasure {
  /** Innenbreite der Leiste von links bis zum rechten Polster. */
  barWidth: number;
  /** Abstand zweier Leisten-Elemente (gap der Leiste). */
  gap: number;
  /** Rechte Kante des letzten Layout-Buttons. */
  buttonsRight: number;
  /** Linke Kante und Oberkante der Kachel-Aktionen, in denselben Koordinaten von der Leiste. */
  actionsLeft: number;
  actionsTop: number;
  /** Unterkante der Layout-Buttons. */
  buttonsBottom: number;
}

export interface MiniSpace {
  /** Breite des Mini-Players. */
  mini: number;
  /** Neue Textbreite der Tastatur-Zeile; null, wenn sie unverändert bleibt. */
  hint: number | null;
}

/** null: kein Platz für den Mini-Player. */
export function miniSpace(m: TileBarMeasure, natural: number, hintWidth: number): MiniSpace | null {
  const sameRow = m.actionsTop < m.buttonsBottom;
  // Je ein gap um den Mini; stehen die Aktionen rechts von ihm, ist frei, was zwischen ihnen und den Buttons bleibt.
  const free = (sameRow ? m.actionsLeft : m.barWidth) - m.buttonsRight - m.gap * (sameRow ? 2 : 1);
  const mini = Math.min(natural, sameRow ? free + hintWidth - LUFT : free - LUFT);
  if (mini < MINI_MIN) return null;
  const fehlt = sameRow ? mini - free : 0;
  return { mini, hint: fehlt > 0 ? Math.max(0, hintWidth - fehlt - LUFT) : null };
}

/**
 * Misst die Leiste und hält `--mini-w`, `--hint-w`, `data-mini-off` und `data-hint-off` aktuell,
 * sobald der Mini-Player erscheint, die Leiste ihre Größe oder ihr Inhalt wechselt. Gibt die
 * Aufräumfunktion zurück.
 */
export function watchTileBarSpace(bar: HTMLElement): () => void {
  const actions = bar.querySelector<HTMLElement>(".tile-actions");
  const fit = () => {
    const mini = bar.querySelector<HTMLElement>(".media-mini");
    const hint = bar.querySelector<HTMLElement>(".tile-keys");
    const buttons = bar.querySelectorAll<HTMLElement>(".tile-layout-btn");
    const last = buttons[buttons.length - 1];
    if (!mini || !actions || !hint || !last) return;
    // Ohne Mini und mit ganzer Tastatur-Zeile messen: so steht der Platz fest, den die Reihe ohne ihn hergibt.
    mini.style.display = "none";
    bar.removeAttribute("data-mini-off");
    bar.style.removeProperty("--hint-w");
    bar.removeAttribute("data-hint-off");
    const style = getComputedStyle(bar);
    const hintWidth = hint.scrollWidth;
    const measure: TileBarMeasure = {
      barWidth: bar.clientWidth - parseFloat(style.paddingRight),
      gap: parseFloat(style.columnGap),
      buttonsRight: last.offsetLeft + last.offsetWidth,
      actionsLeft: actions.offsetLeft,
      actionsTop: actions.offsetTop,
      buttonsBottom: last.offsetTop + last.offsetHeight,
    };
    mini.style.display = "";
    mini.style.flexBasis = "auto";
    // Ein Pixel dazu: ein gerundet zu schmales Feld zieht dem Titel die Ellipsis.
    const natural = mini.offsetWidth + 1;
    mini.style.flexBasis = "";
    const space = miniSpace(measure, natural, hintWidth);
    bar.toggleAttribute("data-mini-off", space === null);
    // Attribut statt hidden: an :has(.media-mini) gebunden, steht die Tastatur-Zeile nach dem Medium von selbst wieder da.
    bar.toggleAttribute("data-hint-off", space?.hint === 0);
    if (space) bar.style.setProperty("--mini-w", `${space.mini}px`);
    if (space?.hint) bar.style.setProperty("--hint-w", `${space.hint}px`);
  };
  // Die Aktionen mitbeobachten: eine andere Schriftgröße ändert sie, ohne dass die Leiste selbst sich rührt.
  const resize = new ResizeObserver(fit);
  const mutate = new MutationObserver(fit);
  resize.observe(bar);
  if (actions) resize.observe(actions);
  mutate.observe(bar, { childList: true, subtree: true, characterData: true });
  fit();
  return () => {
    resize.disconnect();
    mutate.disconnect();
  };
}
