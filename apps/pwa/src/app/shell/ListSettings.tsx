import { ProfilePicker } from "../../features/session/presentation/ProfilePicker.tsx";
import { AppsSettings } from "../../features/apps/presentation/AppsSettings.tsx";
import { AccessSettings } from "../../features/access/presentation/AccessSettings.tsx";
import { DesktopPage } from "../../features/desktop/presentation/DesktopPage.tsx";
import { FleetSettings } from "../../features/fleet/presentation/FleetSettings.tsx";
import { KnowledgeSettings } from "../../features/knowledge/presentation/KnowledgeSettings.tsx";
import { SettingsPage } from "../../features/settings/presentation/SettingsPage.tsx";
import { TeamPairingSettings } from "../../features/team/presentation/TeamPairingSettings.tsx";

/**
 * Die Einstellungsseite mit ihren Bausteinen. Liste (Handy, `App`) und Werkzeugfläche (PC, `ToolPane`)
 * zeigen dieselbe Zusammensetzung; ein neuer Baustein gehört genau hierher.
 */
export function ListSettings({ onSwitchToken }: { onSwitchToken: () => void }) {
  return (
    <SettingsPage
      onSwitchToken={onSwitchToken}
      profile={<ProfilePicker />}
      access={<AccessSettings />}
      fleet={<FleetSettings />}
      knowledge={<KnowledgeSettings />}
      teamPairing={<TeamPairingSettings />}
      pcDesktop={<DesktopPage />}
      apps={<AppsSettings />}
    />
  );
}
