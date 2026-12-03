/** BUG-0053: below this window height (landscape) the dock is compacted and the controls start folded. */
export const SHORT_VIEWPORT_PX = 520;
/** A tile without focus renders new events at most this often (K2 budget 200 ms). */
export const BACKGROUND_FLUSH_MS = 50;
/** Rows a tile without focus keeps in the DOM. */
export const BACKGROUND_ROWS = 150;
/** Rows the focused session keeps by default. BUG-0211: wer nach oben scrollt, bekommt die
 *  frueheren Eintraege dazu — ab der geladenen Unterkanze wird nichts mehr verworfen. */
export const TAIL_ROWS = 500;
/** Tabs that read rather than talk: the composer folds away in a desktop tile. */
export const READING_TABS: ReadonlySet<string> = new Set([
  "diff",
  "forge",
  "bericht",
  "suche",
  "code",
  "umgebung",
  "graph",
  "git",
  "datei",
]);
