/**
 * BUG-0527: Das eingezogene Dock klappt am Desktop per `:hover` auf. Ordnet sich die Seite unter einem
 * ruhenden Zeiger neu (ein Zug endet, ein Zwischenschritt kommt), rückt das sticky Dock weg, der Hover
 * fällt weg — und es klappte zu, bis sich die Maus bewegte.
 *
 * Deshalb: Ein Verlassen hält das Dock offen (`data-rest-open`). Schließt erst die nächste
 * Zeigerbewegung oder der nächste Klick außerhalb — wer wirklich geht, erzeugt die sofort.
 */
import { useEffect, useState } from "preact/hooks";

export function useRestingDock(ref: { current: HTMLElement | null }): void {
  const [resting, setResting] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const leave = () => setResting(true);
    el.addEventListener("pointerleave", leave);
    return () => el.removeEventListener("pointerleave", leave);
  }, [ref]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.toggleAttribute("data-rest-open", resting);
    if (!resting) return;
    const gone = (event: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      const outside =
        event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom;
      if (outside) setResting(false);
    };
    window.addEventListener("pointermove", gone);
    window.addEventListener("pointerdown", gone);
    return () => {
      el.toggleAttribute("data-rest-open", false);
      window.removeEventListener("pointermove", gone);
      window.removeEventListener("pointerdown", gone);
    };
  }, [resting, ref]);
}
