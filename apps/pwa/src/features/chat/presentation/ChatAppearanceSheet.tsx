import { useState } from "preact/hooks";
import { CHAT_ACCENTS, CHAT_FONTS, clampScale, scalePercent, scaleSteps } from "../domain/appearance-options.ts";
import type { ChatAppearancePort, ChatAppearanceView, ChatThemeChoice } from "../application/ports.ts";
import { tChat } from "../i18n.ts";

/**
 * Chat-Fassade WP4 — die Anpassen-Schublade.
 *
 * Sie schreibt über den Aussehens-Port der App exakt dieselben Werte wie die klassische
 * Oberfläche: Akzent, Schrift und Größe gelten in beiden Flächen und in jedem Fenster dieses
 * Geräts. Nichts hier ist chat-eigen — die Schublade ist nur ein zweiter Weg zur selben
 * Einstellung.
 */
const THEME_CHOICES: readonly { id: ChatThemeChoice; key: "chat.theme_auto" | "chat.theme_dark" | "chat.theme_light" }[] = [
  { id: "auto", key: "chat.theme_auto" },
  { id: "dark", key: "chat.theme_dark" },
  { id: "light", key: "chat.theme_light" },
];

const STEPS = scaleSteps();

function swatchColor(choice: (typeof CHAT_ACCENTS)[number], dark: boolean): string {
  const hex = dark ? choice.dark : choice.light;
  return hex ?? "transparent";
}

export function ChatAppearanceSheet({
  appearance,
}: {
  appearance: ChatAppearancePort;
}) {
  const [view, setView] = useState<ChatAppearanceView>(() => appearance.get());
  const [theme, setTheme] = useState<ChatThemeChoice>(() => appearance.theme());
  const dark = theme !== "light";
  const apply = (patch: Partial<ChatAppearanceView>): void => {
    appearance.set(patch);
    setView(appearance.get());
  };

  return (
    <section class="chat-sheet chat-sheet-appearance" aria-label={tChat("chat.customize")}>

      <div class="chat-sheet-group">
        <span class="chat-sheet-label">{tChat("chat.appear_theme")}</span>
        <div class="chat-sheet-choices">
          {THEME_CHOICES.map((choice) => (
            <button
              class={`chat-choice${theme === choice.id ? " is-on" : ""}`}
              type="button"
              aria-pressed={theme === choice.id}
              onClick={() => {
                appearance.setTheme(choice.id);
                setTheme(choice.id);
              }}
            >
              {tChat(choice.key)}
            </button>
          ))}
        </div>
      </div>

      <div class="chat-sheet-group">
        <span class="chat-sheet-label">{tChat("chat.appear_accent")}</span>
        <div class="chat-sheet-choices">
          {CHAT_ACCENTS.map((choice) => (
            <button
              class={`chat-choice chat-accent${(view.accentDark ?? null) === choice.dark && (view.accentLight ?? null) === choice.light ? " is-on" : ""}`}
              type="button"
              aria-pressed={(view.accentDark ?? null) === choice.dark && (view.accentLight ?? null) === choice.light}
              onClick={() => apply({ accentDark: choice.dark, accentLight: choice.light })}
            >
              <span class="chat-accent-dot" style={{ background: swatchColor(choice, dark) }} aria-hidden="true" />
              {choice.label}
            </button>
          ))}
        </div>
      </div>

      <div class="chat-sheet-group">
        <span class="chat-sheet-label">{tChat("chat.appear_font")}</span>
        <div class="chat-sheet-choices">
          {CHAT_FONTS.map((font) => (
            <button
              class={`chat-choice${view.fontUi === font.id ? " is-on" : ""}`}
              type="button"
              aria-pressed={view.fontUi === font.id}
              onClick={() => apply({ fontUi: font.id })}
            >
              {font.label}
            </button>
          ))}
        </div>
      </div>

      <div class="chat-sheet-group">
        <label class="chat-sheet-label" for="chat-scale">
          {tChat("chat.appear_scale")} · {scalePercent(view.fontScale)} %
        </label>
        <input
          id="chat-scale"
          class="chat-scale"
          type="range"
          min={String(STEPS[0] ?? 0.85)}
          max={String(STEPS.at(-1) ?? 1.3)}
          step="0.05"
          value={String(clampScale(view.fontScale))}
          onInput={(e) => apply({ fontScale: Number((e.target as HTMLInputElement).value) })}
        />
      </div>

      <p class="chat-sheet-note">{tChat("chat.customize_soon")}</p>
    </section>
  );
}
