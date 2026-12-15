import { Sheet, Button } from "../shared/ui/index.ts";
import { useEffect, useState } from "preact/hooks";
import {
  activeShortcutIds,
  CATALOG,
  shortcut,
  type ShortcutInfo,
  registerShortcut,
} from "./shortcut-registry.ts";
import { tApp } from "./i18n.ts";

/**
 * EPIC-P51 T51.7: `?` öffnet die Kürzel-Übersicht — vollständig aus der
 * Registry generiert (keine zweite Liste pflegen): überall gültige Kürzel,
 * die gerade offenen Overlays (Esc) und Eingabe-Interaktion mit Ort.
 * Hergezogen aus EPIC-P43 T43.6; ersetzt die TileWorkspace-Hinweiszeile.
 * EPIC-P63 T63.8: Blatt über shared/ui/Sheet.
 */

function Row({ info }: { info: ShortcutInfo }) {
  return (
    <div class="cheatsheet-row">
      <span class="cheatsheet-key">{info.label}</span>
      <span class="cheatsheet-desc">
        {info.description}
        {info.where ? <span class="dim"> — {info.where}</span> : null}
      </span>
    </div>
  );
}

export function CheatSheet() {
  const [open, setOpen] = useState(false);
  const [live, setLive] = useState<string[]>([]);

  useEffect(() => {
    const offToggle = registerShortcut("cheatsheet.toggle", (e) => {
      e.preventDefault();
      setOpen((o) => {
        if (!o) setLive(activeShortcutIds());
        return !o;
      });
    });
    return offToggle;
  }, []);
  useEffect(() => {
    if (!open) return;
    return registerShortcut("cheatsheet.close", (e) => {
      e.preventDefault();
      setOpen(false);
    });
  }, [open]);

  if (!open) return null;
  const globalKm = CATALOG.filter((s) => s.scope === "global" && !s.hidden && !s.localOnly);
  const local = CATALOG.filter((s) => s.localOnly === true);
  // Kontext: Overlay-Esc-Kürzel, deren Panel gerade offen ist (Registry- live).
  const openOverlays = live
    .map((id) => shortcut(id))
    .filter((s): s is ShortcutInfo => s?.scope === "overlay" && s.id !== "cheatsheet.close");

  return (
    <Sheet open onClose={() => setOpen(false)} label={tApp("app.shortcut_overview")} class="cheatsheet">
      <div class="cheatsheet-title">
        <strong>{tApp("app.keyboard_shortcuts")}</strong>
        <Button aria-label={tApp("app.close_overview")} onClick={() => setOpen(false)}>
          ✕
        </Button>
      </div>
      {openOverlays.length > 0 && (
        <>
          <div class="cheatsheet-head dim">{tApp("app.just_open")}</div>
          {openOverlays.map((s) => (
            <Row key={s.id} info={s} />
          ))}
        </>
      )}
      <div class="cheatsheet-head dim">{tApp("app.everywhere")}</div>
      {globalKm.map((s) => (
        <Row key={s.id} info={s} />
      ))}
      <div class="cheatsheet-head dim">{tApp("app.input_interaction")}</div>
      {local.map((s) => (
        <Row key={s.id} info={s} />
      ))}
      <div class="dim cheatsheet-note">
        {tApp("app.assignments_in")} <code>{tApp("app.tastatur_docs")}</code> {tApp("app.firefox_note")}
      </div>
    </Sheet>
  );
}
