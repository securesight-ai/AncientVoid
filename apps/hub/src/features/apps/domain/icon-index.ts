/**
 * EPIC-P125: Das Symbolverzeichnis des Starters — ein gewinnender Pfad je Symbolname. Dieselben Regeln wie
 * `iconIndexScanCommand` in `services/AppLibrary.qml` von Omarchy: SVG vor PNG, früheres Verzeichnis vor
 * späterem, Adwaita und hicolor vor anderen Themen, HighContrast zuletzt, bei PNG die größte Größe.
 */

interface Held {
  path: string;
  png: boolean;
  dir: number;
  tier: number;
  size: number;
}

/** Stufe innerhalb eines Verzeichnisses: Adwaita und hicolor vor allem anderen, HighContrast zuletzt. */
function tierOf(path: string): number {
  if (/\/(Adwaita|AdwaitaLegacy|hicolor)\//.test(path)) return 0;
  return /\/HighContrast\//.test(path) ? 2 : 1;
}

/** Die Kantenlänge aus dem Größenordner eines PNG, etwa `/48x48/`; 0 ohne. */
function pngSize(path: string): number {
  const match = /\/([0-9]+)x[0-9]+[@/]/.exec(path);
  return match ? Number(match[1]) : 0;
}

/** Was der Starter zuerst durchsucht: Symbole von Apps und Geräten, dazu das allgemeine Programmsymbol. */
export function isIndexedIcon(path: string): boolean {
  return /\/(apps|devices)\//.test(path) || (/\/mimetypes\//.test(path) && path.endsWith("/application-x-executable.png"));
}

/** `dirs`: die Dateien je Icon-Verzeichnis in der Ordnung des Starters. */
export function indexIcons(dirs: readonly (readonly string[])[]): Map<string, string> {
  const held = new Map<string, Held>();
  dirs.forEach((files, dir) => {
    for (const path of files) {
      const file = path.slice(path.lastIndexOf("/") + 1);
      const dot = file.lastIndexOf(".");
      if (dot <= 0) continue;
      const name = file.slice(0, dot);
      const png = !file.endsWith(".svg");
      const candidate: Held = { path, png, dir, tier: tierOf(path), size: png ? pngSize(path) : 0 };
      const best = held.get(name);
      // Ein SVG verdrängt ein PNG, wo auch immer das liegt; ein PNG verdrängt nur ein kleineres, gleichartiges.
      if (best === undefined) {
        held.set(name, candidate);
      } else if (!candidate.png) {
        if (best.png || (dir === best.dir && candidate.tier < best.tier)) held.set(name, { ...candidate, size: 0 });
      } else if (best.png && (dir < best.dir || (dir === best.dir && (candidate.tier < best.tier || (candidate.tier === best.tier && candidate.size > best.size))))) {
        held.set(name, candidate);
      }
    }
  });
  return new Map([...held].map(([name, entry]) => [name, entry.path]));
}

/**
 * Der Pfad zum Symbol eines Eintrags: ein absoluter Pfad aus `Icon=`, sonst der Treffer unter Apps und
 * Geräten, sonst irgendwo im Thema (der Starter fragt dort Quickshell), sonst das allgemeine Programmsymbol.
 */
export function resolveIconPath(icon: string | null, indexed: ReadonlyMap<string, string>, themed: ReadonlyMap<string, string>): string | null {
  if (icon !== null && icon.startsWith("/")) return icon;
  const fallback = indexed.get("application-x-executable") ?? null;
  if (icon === null) return fallback;
  return indexed.get(icon) ?? themed.get(icon) ?? fallback;
}

/**
 * Die Art eines Bildes nach ihren ersten Bytes; nur was ein Browser als Symbol zeigt. `null` für alles andere.
 * ICO gehört dazu: Ein absoluter Pfad aus `Icon=` geht im Starter an dessen Bildlader, und der kennt ICO.
 */
export function imageMime(head: Uint8Array): "image/png" | "image/jpeg" | "image/webp" | "image/gif" | "image/svg+xml" | "image/x-icon" | null {
  const text = new TextDecoder().decode(head).trimStart().toLowerCase();
  if (text.startsWith("<") && text.includes("<svg")) return "image/svg+xml";
  const bytes = (at: number): number => head[at] ?? -1;
  // Ein ICO-Behälter: Reserve 0, Art 1 (ein Cursor hat Art 2), mindestens ein Bild.
  if (bytes(0) === 0x00 && bytes(1) === 0x00 && bytes(2) === 0x01 && bytes(3) === 0x00 && bytes(4) > 0) return "image/x-icon";
  if (bytes(0) === 0x89 && bytes(1) === 0x50 && bytes(2) === 0x4e && bytes(3) === 0x47) return "image/png";
  if (bytes(0) === 0xff && bytes(1) === 0xd8 && bytes(2) === 0xff) return "image/jpeg";
  if (bytes(0) === 0x47 && bytes(1) === 0x49 && bytes(2) === 0x46 && bytes(3) === 0x38) return "image/gif";
  if (bytes(0) === 0x52 && bytes(1) === 0x49 && bytes(2) === 0x46 && bytes(3) === 0x46 && bytes(8) === 0x57 && bytes(9) === 0x45 && bytes(10) === 0x42 && bytes(11) === 0x50) {
    return "image/webp";
  }
  return null;
}
