/** Name der Hervorhebung in `68-chat.css` (`::highlight(chat-found)`). */
const FOUND = "chat-found";
/** So weit auseinander gelten zwei Fundwörter noch als eine Stelle. */
const NEARBY = 240;

/** Alle Vorkommen der Fundwörter in einer Nachricht, in Lesereihenfolge. */
function rangesOf(el: Element, words: readonly string[]): { range: Range; at: number; word: string }[] {
  const wanted = words.map((word) => word.toLowerCase());
  const found: { range: Range; at: number; word: string }[] = [];
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let passed = 0; walker.nextNode(); ) {
    const node = walker.currentNode as Text;
    const text = node.data.toLowerCase();
    // „İ“ wird beim Kleinschreiben länger; dann stimmen die Stellen nicht mehr.
    if (text.length === node.data.length) {
      for (const word of wanted) {
        for (let at = text.indexOf(word); at >= 0; at = text.indexOf(word, at + word.length)) {
          const range = new Range();
          range.setStart(node, at);
          range.setEnd(node, at + word.length);
          found.push({ range, at: passed + at, word });
        }
      }
    }
    passed += text.length;
  }
  return found.sort((a, b) => a.at - b.at);
}

/** Die Stelle, an der die meisten verschiedenen Fundwörter beieinanderstehen. */
function densest(found: ReturnType<typeof rangesOf>): Range | null {
  let best: { range: Range; words: number } | null = null;
  for (const [i, one] of found.entries()) {
    const words = new Set(found.slice(i).filter((other) => other.at - one.at < NEARBY).map((other) => other.word)).size;
    if (words > (best?.words ?? 0)) best = { range: one.range, words };
  }
  return best?.range ?? null;
}

/** Zur Nachricht rollen, sie kurz aufleuchten lassen und die Fundwörter darin markieren. */
export function revealSpot(scroller: Element, el: Element, words: readonly string[]): void {
  const found = rangesOf(el, words.filter((word) => word !== ""));
  // Ältere Browser können Wörter nicht markieren; dann zeigt nur das Aufleuchten, wo man ist.
  if ("highlights" in CSS) CSS.highlights.set(FOUND, new Highlight(...found.map((one) => one.range)));
  const top = scroller.getBoundingClientRect().top;
  const entryTop = el.getBoundingClientRect().top - top;
  const wordTop = (densest(found) ?? el).getBoundingClientRect().top - top;
  const third = scroller.clientHeight / 3;
  // Passt der Anfang der Nachricht mit ins Bild, beginnt es dort; sonst steht das Wort im oberen Drittel.
  scroller.scrollTop += wordTop - entryTop < third * 2 ? entryTop - 16 : wordTop - third;
  el.classList.remove("is-found");
  void (el as HTMLElement).offsetWidth;
  el.classList.add("is-found");
}

export function forgetSpot(): void {
  if ("highlights" in CSS) CSS.highlights.delete(FOUND);
}
