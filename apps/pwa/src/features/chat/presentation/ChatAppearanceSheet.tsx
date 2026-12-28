import { useState } from "preact/hooks";
import { CHAT_ACCENTS, CHAT_FONTS, clampScale, scalePercent, scaleSteps } from "../domain/appearance-options.ts";
import type { ChatAppearancePort, ChatAppearanceView, ChatHarnessInfo, ChatSettingsStore, ChatThemeChoice } from "../application/ports.ts";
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

const PERMISSION_LABEL: Record<string, "chat.settings_mode_auto" | "chat.settings_mode_manual" | "chat.settings_mode_plan" | "chat.settings_mode_edits" | "chat.settings_mode_dont_ask" | "chat.settings_mode_allow_all"> = {
  auto: "chat.settings_mode_auto",
  manual: "chat.settings_mode_manual",
  plan: "chat.settings_mode_plan",
  acceptEdits: "chat.settings_mode_edits",
  dontAsk: "chat.settings_mode_dont_ask",
  bypassPermissions: "chat.settings_mode_allow_all",
};

export function ChatAppearanceSheet({
  appearance,
  settings,
  adapterInfo,
  currentModel,
  currentPermissionMode,
  onSettings,
}: {
  appearance: ChatAppearancePort;
  settings: ChatSettingsStore;
  adapterInfo: ChatHarnessInfo | null;
  currentModel: string | null;
  currentPermissionMode: string | null;
  onSettings(patch: { model?: string | null; permissionMode?: string | null }): void;
}) {
  const [view, setView] = useState<ChatAppearanceView>(() => appearance.get());
  const [theme, setTheme] = useState<ChatThemeChoice>(() => appearance.theme());
  const [chosen, setChosen] = useState(() => settings.get());
  const dark = theme !== "light";
  const currentModelNotInCatalog = currentModel !== null && !(adapterInfo?.models ?? []).some((model) => model.id === currentModel);

  const apply = (patch: Partial<ChatAppearanceView>): void => {
    appearance.set(patch);
    setView(appearance.get());
  };

  const applyRuntime = (patch: { model?: string | null; permissionMode?: string | null }): void => {
    setChosen((prev) => ({ ...prev, ...patch }));
    onSettings(patch);
  };

  return (
    <section class="chat-sheet chat-sheet-appearance" aria-label={tChat("chat.customize")}>
      <div class="chat-sheet-group">
        <span class="chat-sheet-label">{tChat("chat.settings_runtime")}</span>
        <div class="chat-sheet-fields">
          <label class="chat-runtime-field">
            <span class="chat-runtime-caption">{tChat("chat.settings_model")}</span>
            <select
              class="chat-runtime-select"
              aria-label={tChat("chat.settings_model")}
              value={currentModelNotInCatalog ? currentModel ?? "" : chosen.model ?? currentModel ?? adapterInfo?.defaultModel ?? ""}
              disabled={currentModelNotInCatalog}
              onChange={(e) => {
                const value = (e.target as HTMLSelectElement).value;
                applyRuntime({ model: value === "" ? null : value });
              }}
            >
              {!currentModelNotInCatalog && <option value="">{tChat("chat.settings_model_default")}</option>}
              {currentModelNotInCatalog && <option value={currentModel}>{currentModel}</option>}
              {(adapterInfo?.models ?? []).map((m) => (
                <option key={m.id} value={m.id}>{m.label ?? m.id}</option>
              ))}
            </select>
            {currentModelNotInCatalog && <span class="chat-runtime-note">{tChat("chat.settings_model_locked")}</span>}
          </label>
          {adapterInfo !== null && adapterInfo.permissionModes.length > 0 && (
            <label class="chat-runtime-field">
              <span class="chat-runtime-caption">{tChat("chat.settings_permission")}</span>
              <select
                class="chat-runtime-select"
                aria-label={tChat("chat.settings_permission")}
                value={chosen.permissionMode ?? currentPermissionMode ?? ""}
                onChange={(e) => {
                  const value = (e.target as HTMLSelectElement).value;
                  applyRuntime({ permissionMode: value === "" ? null : value });
                }}
              >
                <option value="">{tChat("chat.settings_permission_default")}</option>
                {adapterInfo.permissionModes.map((mode) => (
                  <option key={mode} value={mode}>{PERMISSION_LABEL[mode] ? tChat(PERMISSION_LABEL[mode]) : mode}</option>
                ))}
              </select>
            </label>
          )}
        </div>
        {adapterInfo === null && <div class="chat-runtime-note">{tChat("chat.settings_loading")}</div>}
        {adapterInfo !== null && currentModelNotInCatalog === false && (adapterInfo.models ?? []).length === 0 && (
          <div class="chat-runtime-note">{tChat("chat.settings_model_unavailable")}</div>
        )}
      </div>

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
