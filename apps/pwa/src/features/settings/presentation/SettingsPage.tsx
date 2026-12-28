import type { ComponentChildren } from "preact";
import { SidebarSettings } from "./SidebarSettings.tsx";
import { PresetSettings } from "./PresetSettings.tsx";
import { AppearanceSettings } from "./AppearanceSettings.tsx";
import { ConnectionsSettings } from "./ConnectionsSettings.tsx";
import { InferenceSettings } from "./InferenceSettings.tsx";
import { PromptEnhancerSettings } from "./PromptEnhancerSettings.tsx";
import { DevicesSettings } from "./DevicesSettings.tsx";
import { FontSettings } from "./FontSettings.tsx";
import { FormatterSettings } from "./FormatterSettings.tsx";
import { GeminiSettings } from "./GeminiSettings.tsx";
import { KeyboardSettings } from "./KeyboardSettings.tsx";
import { MainSyncSettings } from "./MainSyncSettings.tsx";
import { SessionRulesSettings } from "./SessionRulesSettings.tsx";
import { PreviewSettings } from "./PreviewSettings.tsx";
import { PushSettings } from "./PushSettings.tsx";
import { SecuritySettings } from "./SecuritySettings.tsx";
import { SoundSettings } from "./SoundSettings.tsx";
import { VoiceSettings } from "./VoiceSettings.tsx";

/**
 * Die Einstellungen als eine Seite — dieselbe am Handy (Listenseite) und am Desktop (Werkzeugfläche).
 * Zwei gleich breite Spalten, sobald der Platz reicht (Container-Abfrage, nicht Fenster-Abfrage:
 * in der Werkzeugfläche ist der Platz nicht die Fensterbreite). Die Reihenfolge der DOM-Knoten
 * ist zugleich die Reihenfolge am Handy.
 */
export function SettingsPage({
  onSwitchToken,
  access,
  fleet,
  knowledge,
  teamPairing,
  pcDesktop,
  apps,
  profile,
}: {
  onSwitchToken: () => void;
  /** Access aus app/ injiziert (kein Feature→Feature-Import, T112.72). */
  access: ComponentChildren;
  /** Fleet aus app/ injiziert (kein Feature→Feature-Import, T112.73). */
  fleet: ComponentChildren;
  /** Knowledge aus app/ injiziert (kein Feature→Feature-Import, T112.72). */
  knowledge: ComponentChildren;
  /** Team-Kopplung aus app/ injiziert (kein Feature→Feature-Import). */
  teamPairing: ComponentChildren;
  /** Desktop-UI aus app/ injiziert (kein Feature→Feature-Import, T112.64). */
  pcDesktop: ComponentChildren;
  /** Apps aus app/ injiziert (kein Feature→Feature-Import, EPIC-P115). */
  apps: ComponentChildren;
  profile?: ComponentChildren;
}) {
  return (
    <div class="settings-page">
      <div class="settings-cols">
        <div class="settings-col">
          {profile}
          <AppearanceSettings />
          <SidebarSettings />
          <FontSettings />
          <PresetSettings />
          <PreviewSettings />
          <PushSettings />
          <SoundSettings />
          <KeyboardSettings />
          <VoiceSettings />
        </div>
        <div class="settings-col">
          {access}
          <DevicesSettings desktop={pcDesktop} />
          {fleet}
          {teamPairing}
          <ConnectionsSettings />
          {knowledge}
          <MainSyncSettings />
          <FormatterSettings />
          <SessionRulesSettings />
          <GeminiSettings />
          <InferenceSettings />
          <PromptEnhancerSettings />
          <SecuritySettings onSwitchToken={onSwitchToken} />
          {apps}
        </div>
      </div>
    </div>
  );
}
