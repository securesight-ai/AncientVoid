import type { Page } from "@playwright/test";

/**
 * Ein Passkey im E2E: Chromes virtueller Authentifikator (CTAP2, per DevTools-Protokoll) übernimmt Biometrie
 * und PIN — Anwesenheit und Prüfung des Nutzers werden automatisch bejaht. Er gehört zu dieser Seite und endet
 * mit ihr. Voraussetzungen beim Hub: ein Zugangsweg unter dem Namen, unter dem die Seite offen ist
 * (`hub.localOrigin`), denn ein Passkey gilt je rpId.
 */
export async function virtualAuthenticator(page: Page): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
}
