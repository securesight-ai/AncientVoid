/**
 * EPIC-P85 §3.2 (BUG-0290): die zentrale Link-Klick-Policy. Parser und Renderer
 * bleiben unverändert (markdown.test.ts schützt die Klassifizierung); der Klick
 * entscheidet sich hier — für Chat-Zeilen, Bildvorschau-Links und künftige
 * Renderer an einem Ort. Die Entscheidung ist eine reine
 * Funktion (der Testläufer läuft in Node ohne Browser); installLinkPolicy leistet
 * das DOM-Wiring mit denselben Funktionen, und der E2e-Fall
 * (e2e/specs/link-policy.spec.ts) fährt denselben Weg.
 */

export type LinkZiel = "in-app" | "neutral" | "fenster";

export interface LinkUmgebung {
  ownOrigin(): string;
  standalone(): boolean;
  /** Fensterweg installiert: der Browser meldet das Fenster — null heißt: er konnte nicht. */
  oeffneFenster(url: string): unknown;
  inAppNavigieren(hash: string): void;
  /** Fail-loud: wo kein Weg nachweislich öffnet, folgt sichtbare Rückmeldung mit URL. */
  rueckmeldung(url: string): void;
}

/** Regel 1: eigener Ursprung mit Hash-Route → in-app, auf allen Pfaden.
 * Regel 2: extern im Browser-Tab → unveränderter Weg. Regel 3: extern
 * installiert → Fensterweg mit sichtbarem Fallback. Regel 4: der Rest
 * (mailto und Unbekanntes) bleibt unverändert. */
export function linkZiel(href: string, ownOrigin: string, standalone: boolean): LinkZiel {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return "neutral";
  }
  if (url.protocol === "mailto:") return "neutral";
  if (url.protocol !== "http:" && url.protocol !== "https:") return "neutral";
  if (url.origin === ownOrigin && url.hash.startsWith("#/")) return "in-app";
  return standalone ? "fenster" : "neutral";
}

export type LinkReaktion = "in-app" | "durchgereicht" | "geoeffnet" | "rueckmeldung";

export function linkKlick(href: string, um: LinkUmgebung): LinkReaktion {
  const ziel = linkZiel(href, um.ownOrigin(), um.standalone());
  if (ziel === "in-app") {
    um.inAppNavigieren(new URL(href).hash);
    return "in-app";
  }
  if (ziel === "neutral") return "durchgereicht";
  if (um.oeffneFenster(href)) return "geoeffnet";
  um.rueckmeldung(href);
  return "rueckmeldung";
}

/**
 * DOM-Wiring (main.tsx): Klicks auf Links in der Bubble-Phase auf dem Dokument —
 * damit die Langdruck-Unterdrückung des Tooltip-Layers (Capture) zuerst
 * entscheidet: Gedrückthalten zeigt den Tooltip und löst nicht aus. Ein normaler
 * Klick/Tap erreicht die Policy und wird nach §3.2 behandelt.
 */
export function installLinkPolicy(um: LinkUmgebung): () => void {
  if (typeof document === "undefined") return () => {};
  const onClick = (e: MouseEvent) => {
    // Der Link hat den Klick schon selbst erledigt (Datei im Chat speichern, Video einbetten).
    if (e.defaultPrevented) return;
    const link = e.target instanceof Element ? e.target.closest("a[href]") : null;
    if (!link) return;
    const href = link.getAttribute("href");
    if (!href) return;
    let absolut: string;
    try {
      absolut = new URL(href, window.location.origin).href;
    } catch {
      return;
    }
    if (linkKlick(absolut, um) !== "durchgereicht") e.preventDefault();
  };
  document.addEventListener("click", onClick);
  return () => document.removeEventListener("click", onClick);
}
