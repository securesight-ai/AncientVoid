import { useEffect, useState } from "preact/hooks";
import { attachmentsApi } from "../application/frame.ts";

/** Holt die Bytes als Objekt-URL — der Token bleibt im Header, niemals in der URL. */
export function useObjectUrl(
  attachmentId: string,
  hostId?: string | null,
): { url: string | null; fehlgeschlagen: boolean } {
  const [url, setUrl] = useState<string | null>(null);
  const [fehlgeschlagen, setFehlgeschlagen] = useState(false);
  useEffect(() => {
    const api = attachmentsApi().forHost(hostId);
    let revoke: string | null = null;
    let lebt = true;
    setUrl(null);
    setFehlgeschlagen(false);
    void api.attachmentUrl(attachmentId).then(
      (neue) => {
        if (!lebt) {
          URL.revokeObjectURL(neue);
          return;
        }
        revoke = neue;
        setUrl(neue);
      },
      () => {
        if (lebt) setFehlgeschlagen(true);
      },
    );
    return () => {
      lebt = false;
      if (revoke) URL.revokeObjectURL(revoke);
    };
  }, [attachmentId, hostId]);
  return { url, fehlgeschlagen };
}
