import { useEffect, useState } from "preact/hooks";
import type { WorkspaceStatus } from "@ancientvoid/contracts";
import { useApi } from "./api-context.ts";

/**
 * EPIC-P29 T29.6: Stand der Umgebung einer Sitzung (Phase, Services, Logs, Preview, Retry).
 * K10: offline bleibt der alte Stand sichtbar, markiert mit seinem Zeitstempel.
 */
export function useWorkspaceRuntime(sessionId: string, refreshSeq: number) {
  const api = useApi();
  const [status, setStatus] = useState<WorkspaceStatus | null>(null);
  const [noWorkspace, setNoWorkspace] = useState(false);
  const [offline, setOffline] = useState(false);
  const [standAt, setStandAt] = useState<Date | null>(null);
  const [logsFor, setLogsFor] = useState<string | null>(null);
  const [logs, setLogs] = useState<{ serviceId: string; tail: string } | null>(null);
  const [preview, setPreview] = useState<{ serviceId: string; src: string; expiresAt: number } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const reload = () => {
    void api
      .workspaceStatus(sessionId)
      .then((loaded) => {
        setStatus(loaded);
        setNoWorkspace(false);
        setOffline(false);
        setStandAt(new Date());
      })
      .catch((err: unknown) => {
        if ((err as { status?: unknown })?.status === 404) {
          setNoWorkspace(true);
          setOffline(false);
          setStandAt(new Date());
          return;
        }
        setOffline(true); // K10: alter Stand bleibt sichtbar, markiert
      });
  };

  useEffect(() => {
    let alive = true;
    api
      .workspaceStatus(sessionId)
      .then((loaded) => {
        if (!alive) return;
        setStatus(loaded);
        setNoWorkspace(false);
        setOffline(false);
        setStandAt(new Date());
      })
      .catch((err: unknown) => {
        if (!alive) return;
        if ((err as { status?: unknown })?.status === 404) {
          setNoWorkspace(true);
          setStandAt(new Date());
          return;
        }
        setOffline(true); // ohne bekannten Stand: ehrlicher Offline-Hinweis
        setStandAt(new Date());
      });
    return () => {
      alive = false;
    };
    // refreshSeq = Seq des letzten workspace.*-Events: die Ansicht hängt an
    // dem Ereignisstrom, kein eigener Poll-Timer neben dem 3-s-Session-Poll.
  }, [sessionId, refreshSeq, api]);

  useEffect(() => {
    if (logsFor === null) {
      setLogs(null);
      return;
    }
    let alive = true;
    api
      .workspaceServiceLogs(sessionId, logsFor)
      .then((loaded) => alive && setLogs({ serviceId: loaded.serviceId, tail: loaded.tail }))
      .catch(() => alive && setLogs({ serviceId: logsFor, tail: "(Log nicht erreichbar)" }));
    return () => {
      alive = false;
    };
  }, [sessionId, logsFor, api, refreshSeq]);

  const retry = async () => {
    setBusy("retry");
    setNote(null);
    try {
      const ack = await api.workspaceRetry(sessionId);
      setNote(ack.ok ? "Retry gelaufen — Ursache im Ereignisstrom, neue Phase oben." : `Retry abgelehnt: ${ack.detail ?? "?"}`);
    } catch (err) {
      setNote(`Retry fehlgeschlagen: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(null);
    }
  };

  const openPreview = async (serviceId: string) => {
    setBusy(`preview:${serviceId}`);
    setNote(null);
    try {
      const ticket = await api.workspacePreviewTicket(sessionId, serviceId);
      // Ticket in die URL statt Bearer (iframe kann keine Header setzen) —
      // kurzlebig, gebunden an genau diesen Service (ADR-0051 §6).
      setPreview({
        serviceId,
        src: `${api.workspaceProxyBase(sessionId, serviceId)}/?ticket=${encodeURIComponent(ticket.ticket)}`,
        expiresAt: ticket.expiresAt,
      });
    } catch (err) {
      setNote(`Preview nicht möglich: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(null);
    }
  };
  return { status, noWorkspace, offline, standAt, logsFor, setLogsFor, logs, preview, setPreview, busy, note, reload, retry, openPreview };
}
