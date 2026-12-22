import { useEffect, useState } from "preact/hooks";
import { useFleetFrame } from "./frame-context.ts";
import type { FleetPeer } from "./ports.ts";

export type FleetMessage = { ok: boolean; text: string };

/** T6.2 / ADR-0017: dieser Hub, seine Partner, Einladungscode erzeugen, Partner verbinden und entfernen.
 * `addPeer` und `removePeer` melden zurück, ob es klappte, und rufen bei Erfolg `onDone`; die Meldung für die Person liegt in `message`. */
export function useFleetPeers() {
  const { api } = useFleetFrame();
  const [self, setSelf] = useState<string | null>(null);
  const [peers, setPeers] = useState<FleetPeer[] | null>(null);
  const [invite, setInvite] = useState<{ code: string; expiresAt: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<FleetMessage | null>(null);

  const reload = () =>
    api
      .fleetPeers()
      .then(setPeers)
      .catch(() => setPeers([]));

  useEffect(() => {
    api
      .fleetHello()
      .then((h) => setSelf(h.hostId))
      .catch(() => setSelf(null));
    void reload();
  }, []);

  const createInvite = async () => {
    try {
      setInvite(await api.fleetInvite());
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : "Code fehlgeschlagen" });
    }
  };

  const addPeer = async (url: string, code: string, onDone?: () => void): Promise<boolean> => {
    setBusy(true);
    setMessage(null);
    try {
      const peer = await api.fleetAddPeer(url.trim(), code.trim());
      setMessage({ ok: true, text: `Verbunden mit ${peer.hostId}.` });
      await reload();
      onDone?.();
      return true;
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : "Verbinden fehlgeschlagen" });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const removePeer = async (hostId: string, onDone?: () => void): Promise<boolean> => {
    try {
      await api.fleetRemovePeer(hostId);
      await reload();
      onDone?.();
      return true;
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : "Entfernen fehlgeschlagen" });
      return false;
    }
  };

  return { self, peers, invite, busy, message, setMessage, createInvite, addPeer, removePeer };
}
