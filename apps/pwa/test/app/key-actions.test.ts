import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { KEY_ACTIONS, keyAction, keyLabel, spokenAction } from "../../src/app/key-actions.ts";
import { ENTRY_SHORTCUT } from "../../src/app/shell/Sidebar.tsx";
import { CATALOG, matchesCombo, shortcut } from "../../src/app/shortcut-registry.ts";

/** EPIC-P128 T128.10, AC-P128-9: Aktionen, Kürzel und Knöpfe passen lückenlos zusammen. */
const SRC = join(import.meta.dirname, "../../src");
const source = readdirSync(SRC, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".tsx")).map((f) => readFileSync(join(SRC, f), "utf8")).join("\n");
/** Feste Werte und die Anfänge zusammengesetzter (`workspace.tile-${…}`). */
const onButtons = new Set([
  ...[...source.matchAll(/data-shortcut=(?:"([^"]+)"|\{`([^`$]+)\$\{)/g)].map((m) => m[1] ?? `${m[2]}1`),
  ...[...source.matchAll(/data-shortcut=\{[^}`]*\? "([^"]+)"/g)].map((m) => m[1]!),
  ...Object.values(ENTRY_SHORTCUT).filter((id): id is string => id !== undefined),
]);

/** Die elf Aktionen der Kürzeltabelle im Epic. */
const TABLE = ["sessions.open", "approvals.next", "composer.focus", "view.new", "command.speak", "view.terminal", "view.vault", "list.toggle", "desk.open", "workspace.tile-1", "app.layout"];

describe("Aktionskatalog", () => {
  it("jede Aktion hat ein globales Kürzel und steht nur einmal da", () => {
    for (const { id } of KEY_ACTIONS) expect(shortcut(id), id).toMatchObject({ scope: "global" });
    expect(new Set(KEY_ACTIONS.map((a) => a.id)).size).toBe(KEY_ACTIONS.length);
  });

  it("jedes data-shortcut im Quelltext ist eine bekannte Aktion", () => {
    expect(onButtons.size).toBeGreaterThan(10);
    for (const id of onButtons) {
      expect(shortcut(id), id).toBeDefined();
      // Esc an Schließen-Knöpfen lehrt niemand extra.
      if (shortcut(id)!.scope === "global") expect(keyAction(id), id).toBeDefined();
    }
  });

  it("jede Aktion der Kürzeltabelle steht an einem Knopf", () => {
    expect(TABLE.filter((id) => !onButtons.has(id))).toEqual([]);
  });

  it("keine zwei globalen Kürzel hören auf dieselbe Taste", () => {
    const press = (combo: string) => {
      const parts = combo.split("+");
      const main = parts.at(-1)!;
      return {
        key: main, code: /^[0-9]$/.test(main) ? `Digit${main}` : /^[A-Z]$/.test(main) ? `Key${main}` : main,
        ctrlKey: parts.includes("Ctrl"), altKey: parts.includes("Alt"), shiftKey: parts.includes("Shift"), metaKey: false,
      } as KeyboardEvent;
    };
    const global = CATALOG.filter((s) => s.scope === "global" && !s.localOnly);
    for (const s of global) expect(global.filter((o) => matchesCombo(o, press(s.combo.replace("Plus", "=")))).length, s.combo).toBeLessThanOrEqual(1);
  });

  it("aus dem Terminal wirken nur Fenster und Sessions, alles andere gehört der Shell", () => {
    expect(CATALOG.filter((s) => s.inTerminal).map((s) => s.label)).toEqual(["Alt+1", "Alt+2", "Alt+3", "Alt+4", "Alt+S"]);
  });

  it("Beschriftung und gesprochene Schritte", () => {
    expect(keyLabel(keyAction("workspace.tile-3")!)).toBe("Alt+1–4");
    expect(keyLabel(keyAction("sessions.open")!)).toBe("Alt+S");
    expect(spokenAction({ op: "nav.open", args: { page: "vault" } })).toBe("view.vault");
    expect(spokenAction({ op: "tile.focus", args: { tile: 2 } })).toBe("workspace.tile-1");
    expect(spokenAction({ op: "session.cancel", args: {} })).toBeUndefined();
  });
});
