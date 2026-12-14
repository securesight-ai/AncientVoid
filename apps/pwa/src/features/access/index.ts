import type {
  AccessClient,
  AccessCopyPort,
  AccessSecretHoldPort,
  AccessShell,
} from "./application/ports.ts";
import { resetAccess, wireAccess } from "./application/frame.ts";
import { AccessSettings } from "./presentation/AccessSettings.tsx";
import { SecretHoldDialog } from "./presentation/SecretHoldDialog.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface AccessFeatureDeps {
  api: AccessClient;
  copy: AccessCopyPort;
  shell: AccessShell;
  secretHold: AccessSecretHoldPort;
}

export interface AccessFeature {
  AccessSettings: typeof AccessSettings;
  SecretHoldDialog: typeof SecretHoldDialog;
}

export function createAccessFeature(deps: AccessFeatureDeps): AccessFeature {
  resetAccess();
  wireAccess({
    api: deps.api,
    copy: deps.copy,
    shell: deps.shell,
    secretHold: deps.secretHold,
  });
  return { AccessSettings, SecretHoldDialog };
}
