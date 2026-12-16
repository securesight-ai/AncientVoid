/**
 * Platzteilung für den Mini-Player (BUG-0356, BUG-0354): Er nimmt den freien Platz
 * seiner Reihe — in der Kachelleiste rechts der Layout-Buttons, im schmalen Fenster
 * am Ende der Kopfzeile —, höchstens seine natürliche Breite. Flex allein kann das
 * nicht: Darf er den Zeilenumbruch nicht ändern, nimmt er auch an der Platzverteilung
 * nicht teil. Deshalb wird hier gemessen. Reicht der Platz nicht, lässt der Mini Stufe
 * um Stufe ab („data-mini“ an ihm selbst): Titel mit Ellipsis, drei Tasten, Play/Pause
 * plus Lautstärke-Menü, nur Play/Pause — und unter einer Taste: kein Mini.
 */

/** Stufen von schmal nach breit. */
const STUFEN = ["start", "paar", "tasten", "titel"] as const;
export type MiniStufe = (typeof STUFEN)[number];

/** Kleinstes Titelstück der Stufe „titel“ (Zeichen plus Ellipse) — darunter bleibt der Öffner weg. */
export const TITEL_MIN = 48;
/** Messwerte sind gerundet (offsetWidth, scrollWidth): so viel bleibt am rechten Ende liegen, damit die Reihe hält. */
export const LUFT = 2;

/** Breite des Mini in jeder Stufe, am Element gemessen (Layout-Pixel). */
export interface MiniBreiten {
  /** Öffner mit ganzem Titel und drei Tasten. */
  natural: number;
  /** Öffner mit kleinstem Titelstück und drei Tasten — höchstens natural. */
  titel: number;
  /** Drei Tasten: Play/Pause, leiser, lauter. */
  tasten: number;
  /** Play/Pause und die Lautstärke-Taste; leiser/lauter stehen in ihrem Menü. */
  paar: number;
  /** Nur Play/Pause. */
  start: number;
}

export interface MiniMeasure {
  /** Wo der freie Platz beginnt: rechts dessen, was links vom Mini steht, mit Abstand. */
  freiAb: number;
  /** Wo er endet: links dessen, was rechts vom Mini steht, sonst am Innenrand des Containers. */
  freiBis: number;
  /** Teilt der Mini die Reihe mit den Kachel-Aktionen, weicht deren Tastatur-Zeile. */
  teiltReihe: boolean;
}

export interface MiniSpace {
  /** Breite des Mini-Players. */
  mini: number;
  stufe: MiniStufe;
  /** Neue Textbreite der Tastatur-Zeile; null, wenn sie unverändert bleibt. */
  hint: number | null;
}

/** null: kein Platz für den Mini-Player. */
export function miniSpace(m: MiniMeasure, b: MiniBreiten, hintWidth: number): MiniSpace | null {
  const frei = m.freiBis - m.freiAb;
  const platz = Math.min(b.natural, frei + (m.teiltReihe ? hintWidth : 0) - LUFT);
  const stufe = [...STUFEN].reverse().find((s) => platz >= b[s]);
  if (!stufe) return null;
  // Die breiteste Stufe füllt, was frei ist (Titel-Ellipse); die schmaleren brauchen nur ihre eigene Breite.
  const mini = stufe === "titel" ? platz : b[stufe];
  const fehlt = m.teiltReihe ? mini - frei : 0;
  return { mini, stufe, hint: fehlt > 0 ? Math.max(0, hintWidth - fehlt - LUFT) : null };
}

/**
 * Misst den Container (Kachelleiste oder Kopfzeile) und hält `--mini-w` und `data-mini`
 * am Mini-Player sowie `--hint-w` und `data-hint-off` am Container aktuell, sobald der
 * Mini erscheint, der Container seine Größe oder sein Inhalt wechselt. Gibt die
 * Aufräumfunktion zurück.
 */
export function watchMiniSpace(host: HTMLElement): () => void {
  const fit = () => {
    const mini = host.querySelector<HTMLElement>(".media-mini");
    if (!mini) return;
    const group = mini.parentElement ?? host;
    const right = (el: HTMLElement) => el.offsetLeft + el.offsetWidth;
    // Ohne Mini und mit ganzer Tastatur-Zeile messen: so steht der Platz fest, den die Reihe ohne ihn hergibt.
    mini.style.display = "none";
    host.removeAttribute("data-hint-off");
    host.style.removeProperty("--hint-w");
    const style = getComputedStyle(host);
    const barWidth = host.clientWidth - parseFloat(style.paddingRight);
    const gap = parseFloat(getComputedStyle(group).columnGap);
    const before = mini.previousElementSibling as HTMLElement | null;
    let freiAb: number;
    let freiBis: number;
    let teiltReihe = false;
    if (group === host) {
      // Kachelleiste: der Mini ist selbst Glied der brechenden Reihe, rechts der Layout-Buttons.
      const after = mini.nextElementSibling as HTMLElement | null;
      freiAb = (before ? right(before) : 0) + gap;
      teiltReihe = !!after && !!before && after.offsetTop < before.offsetTop + before.offsetHeight && before.offsetTop < after.offsetTop + after.offsetHeight;
      freiBis = after && teiltReihe ? after.offsetLeft - gap : barWidth;
    } else {
      // Kopfzeile (space-between): Die Werkzeuge-Gruppe schließt rechts ab und weicht durch den Mini
      // nach links aus — frei ist, was in ihrer Reihe zwischen ihr und dem Glied links von ihr bleibt;
      // steht sie allein, die ganze Reihe abzüglich ihrer eigenen Breite. So bleibt es bei denselben Reihen.
      const leading = group.previousElementSibling as HTMLElement | null;
      const sameRow = !!leading && leading.offsetTop < group.offsetTop + group.offsetHeight && group.offsetTop < leading.offsetTop + leading.offsetHeight;
      freiAb = sameRow ? right(leading) + parseFloat(style.columnGap) : 0;
      freiBis = sameRow ? group.offsetLeft - gap : barWidth - group.offsetWidth;
    }
    const hintWidth = host.querySelector<HTMLElement>(".tile-keys")?.scrollWidth ?? 0;
    // Breite je Stufe am Element: ein Pixel dazu, ein gerundet zu schmales Feld zieht dem Titel die Ellipsis.
    mini.style.display = "";
    mini.style.flexBasis = "auto";
    const breiten = {} as MiniBreiten;
    for (const stufe of STUFEN) {
      mini.dataset.mini = stufe;
      breiten[stufe] = mini.offsetWidth + 1;
    }
    breiten.natural = breiten.titel;
    breiten.titel = Math.min(breiten.natural, breiten.natural - (mini.querySelector<HTMLElement>(".media-mini-title")?.clientWidth ?? 0) + TITEL_MIN);
    mini.style.flexBasis = "";
    const space = miniSpace({ freiAb, freiBis, teiltReihe }, breiten, hintWidth);
    mini.dataset.mini = space?.stufe ?? "aus";
    // Attribut statt hidden: an :has(.media-mini) gebunden, steht die Tastatur-Zeile nach dem Medium von selbst wieder da.
    host.toggleAttribute("data-hint-off", space?.hint === 0);
    if (space) {
      mini.style.setProperty("--mini-w", `${space.mini}px`);
      if (space.hint) host.style.setProperty("--hint-w", `${space.hint}px`);
    }
  };
  // Die Geschwister mitbeobachten: eine andere Schriftgröße oder ein Seitenwechsel ändert sie, ohne dass der Container sich rührt.
  const resize = new ResizeObserver(fit);
  const mutate = new MutationObserver(fit);
  resize.observe(host);
  for (const el of host.children) if (!el.matches(".media-mini")) resize.observe(el as HTMLElement);
  mutate.observe(host, { childList: true, subtree: true, characterData: true });
  fit();
  return () => {
    resize.disconnect();
    mutate.disconnect();
  };
}
