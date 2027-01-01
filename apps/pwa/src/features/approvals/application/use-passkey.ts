import { startRegistration } from "@simplewebauthn/browser";
import type { PublicKeyCredentialCreationOptionsJSON } from "@simplewebauthn/browser";
import { useEffect, useState } from "preact/hooks";
import type { ApprovalsClient } from "./ports.ts";
import { tApprovals } from "../i18n.ts";

/**
 * BUG-0483: der Passkey-Stand dieses Geräts auf dieser Adresse — die Karte kennt ihn, bevor der Mensch klickt,
 * und nennt den Weg, statt beim Klick mit dem Text des Hubs zu enden.
 */
export type PasskeyState =
  /** Passkey registriert — Freigeben läuft über die Biometrie. */
  | "registered"
  /** Kein Passkey registriert — die Karte bietet die Registrierung und den ausdrücklichen Weg an. */
  | "none"
  /** Auf diesem Zugangsweg kann keiner entstehen: Hub ohne WebAuthn oder Adresse ohne Zugangsweg. */
  | "unavailable"
  /** Noch unbekannt: nicht geladen, oder der Hub antwortete nicht. */
  | null;

/** Was die Status-Anfrage über den Passkey aussagt. 501/403 heißen: hier kann keiner entstehen. */
export function passkeyStateFrom(answer: unknown): PasskeyState {
  if (typeof answer === "object" && answer !== null && "registered" in answer && typeof answer.registered === "boolean") {
    return answer.registered ? "registered" : "none";
  }
  if (typeof answer === "object" && answer !== null && "status" in answer && typeof answer.status === "number" && (answer.status === 501 || answer.status === 403)) {
    return "unavailable";
  }
  return null;
}

/** Der Hub antwortet mit einem strukturierten `code` (etwa `passkey_missing`, `passkey_registered`). */
export function hubSays(err: unknown, code: string): boolean {
  return typeof err === "object" && err !== null && "code" in err && err.code === code;
}

/** Fragt den Passkey-Stand, sofern `client` gesetzt ist; `register` legt den Passkey direkt von der Karte an. */
export function usePasskey(client: ApprovalsClient | undefined) {
  const [state, setState] = useState<PasskeyState>(null);
  const [registering, setRegistering] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!client) return;
    let alive = true;
    client
      .webauthnStatus()
      .then((res) => alive && setState(passkeyStateFrom(res)))
      .catch((err: unknown) => alive && setState(passkeyStateFrom(err)));
    return () => {
      alive = false;
    };
  }, [client]);

  /** Legt den Passkey direkt von der Karte an; `registering` und `error` gehören dazu. */
  const register = async () => {
    if (!client) return;
    setRegistering(true);
    setError("");
    try {
      const options = (await client.webauthnRegisterOptions()) as PublicKeyCredentialCreationOptionsJSON;
      const attestation = await startRegistration({ optionsJSON: options });
      const result = await client.webauthnRegisterVerify(attestation);
      if (result.ok) setState("registered");
    } catch (err) {
      setError(err instanceof Error && err.name === "NotAllowedError"
        ? tApprovals("approvals.passkey_not_allowed", { host: location.hostname })
        : err instanceof Error ? err.message : tApprovals("approvals.biometric_failed"));
    } finally {
      setRegistering(false);
    }
  };
  return { state, setState, register, registering, error };
}
