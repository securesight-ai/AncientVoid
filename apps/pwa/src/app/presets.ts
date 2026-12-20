/**
 * Gerätevorgaben dieser App: Theme und Aussehen kommen aus der Shell, die Vorgaben selbst
 * aus dem settings-Feature. Einmal gebaut; Boot-Paint, Fenster und Einstellungen teilen sie.
 */
import { createPresets } from "../features/settings/infrastructure/presets.ts";
import { getAppearance, setAppearance } from "./appearance.ts";
import { applyTheme, getTheme, subscribeTheme } from "./theme.ts";

export const presets = createPresets({
  theme: { getTheme, applyTheme, subscribeTheme },
  appearance: { getAppearance, setAppearance },
});
