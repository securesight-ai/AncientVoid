/**
 * ADR-0150: Zugangsweg und Relying-Party. Ein Passkey gilt für genau ein Paar aus rpId und Origin —
 * ist der Hub unter mehreren Adressen erreichbar, gehört zu jeder ein eigener Passkey.
 */

/** Ein Zugangsweg, wie der Hub ihn aus der Konfiguration liest (strukturgleich zu `server.accessPaths`). */
export interface AccessPathInput {
  network: "tailscale" | "netbird" | "https";
  url: string;
  rpId?: string | undefined;
}

/** WebAuthn-Relying-Party eines Zugangswegs. */
export interface RelyingParty {
  rpId: string;
  origin: string;
}

/** Die Relying-Parties des Hub in Konfigurationsreihenfolge; der erste Weg ist die bisherige Einzeladresse. */
export interface RelyingPartiesConfig {
  rpName: string;
  parties: readonly RelyingParty[];
}

/** Was eine Anfrage über ihren Zugangsweg verrät: den Origin der aufrufenden Seite, sonst nur ihren Host. */
export interface RelyingPartyRequest {
  origin?: string;
  host?: string;
}

export function relyingPartiesFrom(input: {
  rpName: string;
  rpId: string;
  origin: string;
  accessPaths: readonly AccessPathInput[];
}): RelyingPartiesConfig {
  const parties: RelyingParty[] = [{ rpId: input.rpId, origin: new URL(input.origin).origin }];
  for (const path of input.accessPaths) {
    const url = new URL(path.url);
    // Die erste Nennung einer Adresse gilt — so lässt sich der bisherigen Einzeladresse nichts umbiegen.
    if (parties.some((party) => party.origin === url.origin)) continue;
    parties.push({ rpId: path.rpId ?? url.hostname, origin: url.origin });
  }
  return { rpName: input.rpName, parties };
}

export function resolveRelyingParty(cfg: RelyingPartiesConfig, request: RelyingPartyRequest): RelyingParty | null {
  const { parties } = cfg;
  const einzige = parties.length === 1 ? parties[0] : undefined;
  // Ein POST trägt immer den Origin der Seite. Stimmt er mit keinem Weg überein, entscheidet er allein:
  // ein Host ließe sich von einer fremden Seite mitgeben, der Origin nicht.
  if (request.origin !== undefined) {
    return parties.find((party) => party.origin === request.origin) ?? einzige ?? null;
  }
  const host = request.host?.toLowerCase();
  const ueberHost = host === undefined ? undefined : parties.find((party) => new URL(party.origin).host === host);
  return ueberHost ?? einzige ?? null;
}
