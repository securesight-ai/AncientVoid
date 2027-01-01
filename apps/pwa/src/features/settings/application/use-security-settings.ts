import { tSettings } from "../i18n.ts";
import { useEffect, useState } from "preact/hooks";
import { startRegistration } from "@simplewebauthn/browser";
import type { PublicKeyCredentialCreationOptionsJSON } from "@simplewebauthn/browser";
import { useSettingsFrame } from "./frame-context.ts";

/** Sicherheit & Verbindung: Passkey-Status, Registrierung, Token-Anzeige, Projektzahl. */
export function useSecuritySettings() {
  const settingsFrame = useSettingsFrame();
  const [check, setCheck] = useState<import("@ancientvoid/contracts").PaketCheck | null>(null);
  const [checkError, setCheckError] = useState(false);
  const [modelle, setModelle] = useState<string[]>([]);
  async function ladeModelle() {
    setSaving(true);
    try {
      const ids = await settingsFrame.api.paketModelle();
      setModelle(ids);
      setCheckError(!ids.length);
    } catch {
      setCheckError(true);
    } finally {
      setSaving(false);
    }
  }
  const [saving, setSaving] = useState(false);
  async function toggleCheck(update: Partial<Pick<NonNullable<typeof check>, "enabled" | "stunde" | "quelle" | "modell">>) {
    const previous = check;
    if (check) setCheck({ ...check, ...update });
    setSaving(true);
    try {
      setCheck(await settingsFrame.api.paketCheck(update));
      setCheckError(false);
    } catch {
      setCheck(previous);
      setCheckError(true);
    } finally {
      setSaving(false);
    }
  }
  const [projectCount, setProjectCount] = useState<number | null>(null);
  // T2.5: null = unknown/loading, undefined = webauthn not configured on
  // this hub (501) — kept distinct from "false" (configured, not
  // registered yet) so the row can say the right thing in each case.
  const [passkey, setPasskey] = useState<boolean | null | undefined>(null);
  const [passkeyBusy, setPasskeyBusy] = useState(false);
  const [passkeyError, setPasskeyError] = useState("");

  useEffect(() => {
    let alive = true;
    settingsFrame.api.paketCheck().then(value => alive && setCheck(value)).catch(() => alive && setCheckError(true));
    settingsFrame.api
      .projects()
      .then((res) => {
        if (alive) setProjectCount(res.projects.length);
      })
      .catch(() => {
        if (alive) setProjectCount(null);
      });
    settingsFrame.api
      .webauthnStatus()
      .then((res) => alive && setPasskey(res.registered))
      .catch(() => alive && setPasskey(undefined));
    return () => {
      alive = false;
    };
  }, []);

  const registerPasskey = async () => {
    setPasskeyBusy(true);
    setPasskeyError("");
    try {
      const options = (await settingsFrame.api.webauthnRegisterOptions()) as PublicKeyCredentialCreationOptionsJSON;
      const attestation = await startRegistration({ optionsJSON: options });
      const result = await settingsFrame.api.webauthnRegisterVerify(attestation);
      setPasskey(result.ok);
    } catch (err) {
      setPasskeyError(err instanceof Error && err.name === "NotAllowedError"
        ? tSettings("settings.passkey_not_allowed", { host: location.hostname })
        : err instanceof Error ? err.message : "Passkey-Registrierung fehlgeschlagen");
    } finally {
      setPasskeyBusy(false);
    }
  };

  return { check, checkError, saving, modelle, ladeModelle, toggleCheck, projectCount, passkey, passkeyBusy, passkeyError, registerPasskey, hasToken: Boolean(settingsFrame.api.currentToken()) };
}
