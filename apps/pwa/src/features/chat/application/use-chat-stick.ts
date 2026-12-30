import { useEffect, useRef } from "preact/hooks";

/**
 * Der Verlauf bleibt unten, solange der Mensch unten liest. Ob er das tut, zählt vor dem Wachsen: Danach gemessen, galt schon eine
 * Liste von drei Weiterfragen als „hochgescrollt“, und sie blieb hinter der Eingabe verborgen.
 * `force`: eine eigene Frage oder eine neue Freigabe holt das Ende immer hervor.
 */
export function useChatStick(scrollRef: { current: HTMLElement | null }, deps: readonly unknown[], force: () => boolean): void {
  const atEnd = useRef(true);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const note = (): void => { atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; };
    el.addEventListener("scroll", note, { passive: true });
    return () => el.removeEventListener("scroll", note);
  }, []);
  useEffect(() => {
    const el = scrollRef.current;
    const forced = force();
    if (!el || (!forced && !atEnd.current)) return;
    el.scrollTop = el.scrollHeight;
    atEnd.current = true;
  }, deps);
}
