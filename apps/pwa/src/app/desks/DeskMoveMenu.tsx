import { useEffect, useRef, useState } from "preact/hooks";
import { Chip } from "../../shared/ui/index.ts";
import { tApp } from "../i18n.ts";
import { useLiveDesks } from "./live.ts";

/** EPIC-P128 T128.18: die gewählte Kachel auf einen anderen Bildschirm legen. Steht in der Kachelleiste, ab 1280 px (69-desks.css). */
export function DeskMoveMenu({ disabled, onMove, onNew }: { disabled: boolean; onMove: (desk: number) => void; onNew: () => void }) {
  const desks = useLiveDesks();
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    wrap.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
    document.addEventListener("pointerdown", outside, true);
    return () => document.removeEventListener("pointerdown", outside, true);
  }, [open]);
  const pick = (action: () => void) => () => {
    setOpen(false);
    action();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (!open) return;
    if (e.key === "Escape") {
      e.stopPropagation();
      e.preventDefault();
      setOpen(false);
      wrap.current?.querySelector("button")?.focus();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const items = [...wrap.current!.querySelectorAll<HTMLElement>("[role=menuitem]")];
      const at = items.indexOf(document.activeElement as HTMLElement);
      items[(at + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length]?.focus();
    }
  };
  return (
    <span class="desk-move" ref={wrap} onKeyDown={onKeyDown}>
      <Chip title={tApp("windows.desk_move_title")} aria-haspopup="menu" aria-expanded={open} disabled={disabled} onClick={() => setOpen(!open)}>
        {tApp("windows.desk_move")}
      </Chip>
      {open && (
        <div class="desk-menu" role="menu" aria-label={tApp("windows.desk_move_title")}>
          {desks.map((n) => (
            <button key={n} type="button" role="menuitem" onClick={pick(() => onMove(n))}>
              {tApp("windows.desk_move_to", { n })}
            </button>
          ))}
          <button type="button" role="menuitem" onClick={pick(onNew)}>
            {tApp("windows.desk_move_new")}
          </button>
        </div>
      )}
    </span>
  );
}
