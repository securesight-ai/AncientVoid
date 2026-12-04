import type { ComponentChildren } from "preact";
import type { SessionTab } from "../domain/session-tab.ts";

/** EPIC-P18: set when this view is one tile of the desktop workspace —
 * several SessionTails then share one page. */
export interface TileContext {
  /** The focused tile owns the command context (T9.4). */
  active: boolean;
  /** A small tile starts with the controls folded away (P18 premortem 3). */
  compact: boolean;
  /** EPIC-P43 T43.6: der Kachelkopf — Griff und Nummer vorn, Herauslösen und Leeren hinten; die Reiter
   * stehen dazwischen statt in einer senkrechten Leiste. */
  head?: { start: ComponentChildren; end: ComponentChildren };
  /** EPIC-P43 T43.7 (ADR-0068): ein Ansichtsfenster zeigt genau diesen Reiter — ohne Reiter, Antwortfeld und Menü. */
  only?: SessionTab;
}
