import { useEffect, useState } from "preact/hooks";
import type { EndpointEntryView, EndpointKind, VoidWardenConnectionView } from "@ancientvoid/contracts";
import { useSettingsFrame } from "./frame-context.ts";

type Message = { ok: boolean; text: string };
type ForgeGithub = { tokenFile: string | null; present: boolean } | null;

export type EndpointInput = { name: string; kind: EndpointKind; baseUrl: string; models: string[]; apiKey?: string | null };

/**
 * Verbindungs-Registry (Optionen): Laden, Speichern und Meldungen. Die Anzeige hält nur die Formularfelder;
 * `onSaved` läuft nach dem Hub-Aufruf und vor dem Neuladen (wie das Zurücksetzen des Formulars vorher).
 */
export function useConnections() {
  const settingsFrame = useSettingsFrame();
  const hubApi = settingsFrame.api;
  const [voidwarden, setVoidwarden] = useState<VoidWardenConnectionView[] | null>(null);
  const [endpoints, setEndpoints] = useState<EndpointEntryView[] | null>(null);
  const [forgeGithub, setForgeGithub] = useState<ForgeGithub>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const [busy, setBusy] = useState(false);
  /** Einmalig sichtbares Token nach Anlegen/Erneuern — nach dem Verlassen weg. */
  const [issued, setIssued] = useState<{ name: string; token: string } | null>(null);

  const reload = () =>
    hubApi
      .connections()
      .then((c) => {
        setVoidwarden(c.voidwarden);
        setEndpoints(c.endpoints);
        setForgeGithub(c.forge?.github ?? null);
      })
      .catch(() => {
        setVoidwarden(null);
        setEndpoints(null);
      });

  useEffect(() => {
    void reload();
  }, []);

  const run = async (work: () => Promise<void>): Promise<boolean> => {
    setBusy(true);
    setMessage(null);
    try {
      await work();
      return true;
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : "fehlgeschlagen" });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const copyToken = (token: string) => {
    // ADR-0090: ein Token ist kein Ablage-Stoff — die Zwischenablage ja, die Ablage nein.
    void settingsFrame.copy.copyText(token).then((ok) =>
      setMessage(ok ? { ok: true, text: "Token kopiert." } : { ok: false, text: "Kopieren nicht erlaubt — bitte von Hand markieren." }),
    );
  };

  const saveVoidWarden = (edit: VoidWardenConnectionView | null, body: { name: string; endpoint?: string; rotate?: boolean }, onSaved: () => void) =>
    run(async () => {
      const res = edit ? await hubApi.updateVoidWarden(edit.id, body) : await hubApi.addVoidWarden(body);
      if (res.token) setIssued({ name: res.connection.name, token: res.token });
      setMessage({ ok: true, text: edit ? "Verbindung gespeichert." : "Verbindung angelegt." });
      onSaved();
      await reload();
    });

  const removeVoidWarden = (id: string) =>
    run(async () => {
      await hubApi.removeVoidWarden(id);
      setMessage({ ok: true, text: "Verbindung gelöscht, Token zurückgezogen." });
      await reload();
    });

  const saveEndpoint = (edit: EndpointEntryView | null, body: EndpointInput, onSaved: () => void) =>
    run(async () => {
      await (edit ? hubApi.updateEndpoint(edit.id, body) : hubApi.addEndpoint(body));
      setMessage({ ok: true, text: edit ? "Endpoint gespeichert." : "Endpoint angelegt." });
      onSaved();
      await reload();
    });

  const removeEndpoint = (id: string) =>
    run(async () => {
      await hubApi.removeEndpoint(id);
      setMessage({ ok: true, text: "Endpoint gelöscht." });
      await reload();
    });

  const probe = (e: EndpointEntryView) =>
    run(async () => {
      const res = await hubApi.probeEndpoint(e.id);
      setEndpoints((prev) => (prev ? prev.map((x) => (x.id === e.id ? res.endpoint : x)) : prev));
      setMessage(res.endpoint.probe?.ok ? { ok: true, text: `„${e.name}“ antwortet (HTTP ${res.endpoint.probe.httpStatus}).` } : { ok: false, text: `„${e.name}“ nicht erreichbar.` });
    });

  const saveGitHubToken = async (token: string, onSaved: () => void): Promise<boolean> => {
    const ok = await run(async () => {
      const res = await hubApi.connectionSetGitHubToken(token);
      setMessage({ ok: true, text: `GitHub-Token gespeichert (${res.tokenFile}) — die Issue-Bridge übernimmt ihn mit dem nächsten Poll.` });
      await reload();
    });
    if (ok) onSaved();
    return ok;
  };

  return {
    voidwarden,
    endpoints,
    forgeGithub,
    message,
    busy,
    issued,
    clearIssued: () => setIssued(null),
    copyToken,
    saveVoidWarden,
    removeVoidWarden,
    saveEndpoint,
    removeEndpoint,
    probe,
    saveGitHubToken,
  };
}
