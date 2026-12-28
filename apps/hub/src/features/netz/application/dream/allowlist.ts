/**
 * EPIC-P110 T110.11: Fix-Allowlist für den Traumzyklus.
 * Definiert, welche Fixes automatisch ausgeführt werden dürfen.
 */

/** Ein erlaubter Fix. */
export interface AllowlistEintrag {
  /** Muster für den Befehl (Regex). */
  muster: RegExp;
  /** Beschreibung des Fixes. */
  beschreibung: string;
  /** Ob der Fix automatisch ausgeführt werden darf. */
  auto: boolean;
  /** Ob eine Freigabe erforderlich ist. */
  freigabeErforderlich: boolean;
}

/**
 * Die Allowlist für automatische Fixes.
 * Nur Fixes, die hier explizit erlaubt sind, dürfen automatisch ausgeführt werden.
 */
export const FIX_ALLOWLIST: readonly AllowlistEintrag[] = [
  {
    muster: /^journalctl --vacuum-size=1G$/,
    beschreibung: "Journal aufräumen (auf 1GB begrenzen)",
    auto: true,
    freigabeErforderlich: false,
  },
  {
    muster: /^rm -rf \/tmp\/agent-[^\s]+$/,
    beschreibung: "Alte Agent-Temp-Dateien löschen",
    auto: true,
    freigabeErforderlich: false,
  },
  {
    muster: /^rm -rf \/tmp\/[^\s]+-wt$/,
    beschreibung: "Alte Worktree-Temp-Dateien löschen",
    auto: true,
    freigabeErforderlich: false,
  },
  // Weitere erlaubte Fixes können hier hinzugefügt werden
];

/**
 * Prüft, ob ein Befehl in der Allowlist ist.
 */
export function istInAllowlist(befehl: string): AllowlistEintrag | null {
  for (const eintrag of FIX_ALLOWLIST) {
    if (eintrag.muster.test(befehl)) {
      return eintrag;
    }
  }
  return null;
}

/**
 * Prüft, ob ein Befehl automatisch ausgeführt werden darf.
 */
export function darfAutoAusgefuehrtWerden(befehl: string): boolean {
  const eintrag = istInAllowlist(befehl);
  return eintrag !== null && eintrag.auto && !eintrag.freigabeErforderlich;
}

/**
 * Gibt den Grund zurück, warum ein Befehl nicht automatisch ausgeführt werden darf.
 */
export function warumNichtAuto(befehl: string): string | null {
  const eintrag = istInAllowlist(befehl);
  if (!eintrag) {
    return "Befehl ist nicht in der Allowlist";
  }
  if (!eintrag.auto) {
    return "Befehl ist nicht als automatisch erlaubt markiert";
  }
  if (eintrag.freigabeErforderlich) {
    return "Befehl erfordert eine Freigabe";
  }
  return null;
}