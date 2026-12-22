import { useEffect, useState } from "preact/hooks";
import { useTeamFrame } from "./frame-context.ts";
import type { TeamPairingStatus, TeamPeerPin } from "./ports.ts";
import { tTeam } from "../i18n.ts";

const POLL_MS = 2_000;

/** EPIC-P83 T83.3 (V6, ADR-0118 §7): Stand der Team-Kopplung (alle 2 s), Einladung erzeugen, beitreten und
 * Codes bestätigen. `join` und `confirm` melden zurück, ob es klappte, und rufen bei Erfolg `onDone`; der Text für die Person steht in `message`. */
export function useTeamPairing() {
  const { api } = useTeamFrame();
  const [status, setStatus] = useState<TeamPairingStatus | null>(null);
  const [pins, setPins] = useState<TeamPeerPin[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [available, setAvailable] = useState(true);

  const reload = async () => {
    try {
      const [s, p] = await Promise.all([api.pairingStatus(), api.pins()]);
      setStatus(s);
      setPins(p);
      setAvailable(s.configured !== false);
    } catch {
      setStatus(null);
      setAvailable(false);
    }
  };

  useEffect(() => {
    void reload();
    const id = setInterval(() => void reload(), POLL_MS);
    return () => clearInterval(id);
  }, []);

  const invite = async () => {
    setBusy(true);
    setMessage(null);
    try {
      await api.invite("Team");
      setMessage({ ok: true, text: tTeam("team.invite_created") });
      setStatus(await api.pairingStatus());
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : tTeam("team.invite_failed") });
    } finally {
      setBusy(false);
    }
  };

  const join = async (inviteText: string, onDone?: () => void): Promise<boolean> => {
    setBusy(true);
    setMessage(null);
    try {
      await api.join(inviteText.trim(), "Mein Hub");
      setMessage({ ok: true, text: tTeam("team.joined") });
      await reload();
      onDone?.();
      return true;
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : tTeam("team.join_failed") });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const confirm = async (code: string, onDone?: () => void): Promise<boolean> => {
    setBusy(true);
    setMessage(null);
    try {
      // Einladende Seite hat inviteText; Beitretende nicht.
      if (status?.inviteText) await api.confirmCodeB(code.trim());
      else await api.confirmCodeA(code.trim());
      setMessage({ ok: true, text: tTeam("team.code_ok") });
      await reload();
      onDone?.();
      return true;
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : tTeam("team.code_failed") });
      return false;
    } finally {
      setBusy(false);
    }
  };

  return { status, pins, busy, message, available, invite, join, confirm };
}
