import { z } from "zod";

/** Ein Origin: Schema http(s), Host, optional Port — ohne Pfad, Abfrage, Anmeldedaten und Fragment. */
export function istOrigin(wert: string): boolean {
  try {
    const url = new URL(wert);
    return (
      (url.protocol === "http:" || url.protocol === "https:") &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      (url.pathname === "/" || url.pathname === "")
    );
  } catch {
    return false;
  }
}

/**
 * ADR-0150: ein Zugangsweg — eine Adresse, unter der die PWA diesen Hub erreicht. WebAuthn bindet einen
 * Passkey an genau eine Adresse; die bisherige Einzeladresse (`webauthn.rpId`/`webauthn.origin`) bleibt der erste Weg.
 */
export const AccessPathConfig = z.object({
  /** `tailscale` (tailscale serve), `netbird` (Overlay-Adresse vor einem HTTPS-Proxy) oder `https` (kein von beiden). */
  network: z.enum(["tailscale", "netbird", "https"]),
  url: z
    .string()
    .url()
    .refine(istOrigin, "url muss ein Origin sein: Schema, Host, optional Port — ohne Pfad, Abfrage oder Anmeldedaten"),
  /** WebAuthn-rpId dieses Wegs; ohne Angabe der Hostname der URL. */
  rpId: z.string().min(1).optional(),
});
export type AccessPathConfig = z.infer<typeof AccessPathConfig>;
