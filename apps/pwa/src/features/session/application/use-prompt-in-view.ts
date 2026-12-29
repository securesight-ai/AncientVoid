import { useEffect, useState } from "preact/hooks";

/** Ist die Nachricht mit dieser `seq` im Gespräch gerade zu sehen? Dann braucht sie oben keine Wiederholung. */
export function usePromptInView(tail: { current: HTMLElement | null }, seq: number): boolean {
  const [inView, setInView] = useState(true);
  useEffect(() => {
    const box = tail.current;
    if (!box) return;
    let frame = 0;
    const look = (): void => {
      frame = 0;
      const line = box.querySelector(`[data-seq="${seq}"]`)?.getBoundingClientRect();
      const view = box.getBoundingClientRect();
      setInView(line !== undefined && line.bottom > view.top + 24 && line.top < view.bottom);
    };
    const soon = (): void => { frame ||= requestAnimationFrame(look); };
    const size = new ResizeObserver(soon);
    size.observe(box);
    if (box.firstElementChild) size.observe(box.firstElementChild);
    box.addEventListener("scroll", soon, { passive: true });
    soon();
    return () => {
      cancelAnimationFrame(frame);
      size.disconnect();
      box.removeEventListener("scroll", soon);
    };
  }, [tail, seq]);
  return inView;
}
