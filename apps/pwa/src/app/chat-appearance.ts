/**
 * Chat-Fassade WP4 — der Aussehens-Port, gereicht von der App.
 *
 * Die Chat-Schublade schreibt exakt dieselben Werte wie die klassische Oberfläche:
 * `app/appearance.ts` (Akzent je Hell/Dunkel, Schrift, Größe) und `app/theme.ts`
 * (Hell/Dunkel nach System oder Wahl). Eine Änderung wirkt in beiden Oberflächen und in
 * jedem Fenster dieses Geräts — es gibt keine zweite, konkurrierende Optik-Ablage.
 */
import type { ChatAppearancePort, ChatAppearanceView, ChatThemeChoice } from "../features/chat/index.ts";
import { getAppearance, setAppearance, subscribeAppearance, type Appearance } from "./appearance.ts";
import { applyThemePreference, getThemePreference } from "./theme.ts";

/** Die Schriftnamen der Oberfläche (`app/appearance.ts`); eine unbekannte Wahl wird ignoriert. */
const FONT_IDS = ["inter", "atkinson", "system-sans", "jetbrains-mono", "ibm-plex-mono", "system-mono"] as const;
type FontId = (typeof FONT_IDS)[number];

function fontId(value: string | undefined, fallback: FontId): FontId {
  if (value === undefined) return fallback;
  return (FONT_IDS as readonly string[]).includes(value) ? (value as FontId) : fallback;
}

function viewOf(a: Appearance): ChatAppearanceView {
  return {
    accentDark: a.accent.dark,
    accentLight: a.accent.light,
    fontUi: a.fontUi,
    fontScale: a.fontScale,
  };
}

/** Patches aus der Schublade, ohne die Felder zu zerstören, die hier nicht gewählt werden. */
function merge(current: Appearance, patch: Partial<ChatAppearanceView>): Appearance {
  return {
    ...current,
    accent: {
      dark: patch.accentDark === undefined ? current.accent.dark : patch.accentDark,
      light: patch.accentLight === undefined ? current.accent.light : patch.accentLight,
    },
    fontUi: fontId(patch.fontUi, current.fontUi),
    fontScale: patch.fontScale ?? current.fontScale,
  };
}

export function createChatAppearancePort(): ChatAppearancePort {
  return {
    get: () => viewOf(getAppearance()),
    set: (patch) => {
      setAppearance(merge(getAppearance(), patch));
    },
    subscribe: (listener) => subscribeAppearance((next) => listener(viewOf(next))),
    theme: () => getThemePreference(),
    setTheme: (choice: ChatThemeChoice) => applyThemePreference(choice),
  };
}
