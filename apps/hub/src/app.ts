/**
 * Einstieg der App-Fabrik. Die Verdrahtung liegt in `composition/app*.ts` (EPIC-P106 T106.67, D3);
 * diese Datei hält nur die bisherigen Importpfade für Tests und `main` offen.
 */
export { createHubApp, redactUrl } from "./composition/app.ts";
export type { HubAppDeps, VaultHttpRegistration } from "./composition/app-deps.ts";
export { WS_PROTOCOL_VERSION } from "@ancientvoid/contracts";
