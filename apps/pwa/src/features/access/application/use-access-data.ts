import { useEffect, useState } from "preact/hooks";
import type { AccessInventory, AccessState } from "@ancientvoid/contracts";
import { tAccess } from "../i18n.ts";
import { useAccessFrame } from "./frame-context.ts";
import type { AccessNotice } from "./ports.ts";

export interface Loaded<T> {
  data: T | null;
  /** Set when the copy was saved earlier and the hub did not answer now. */
  cachedAt: string | null;
  error: string;
}
const empty = { data: null, cachedAt: null, error: "" };

async function load<T>(read: () => Promise<{ data: T; cachedAt: string | null }>): Promise<Loaded<T>> {
  try {
    return { ...(await read()), error: "" };
  } catch (err) {
    return { data: null, cachedAt: null, error: (err as { status?: number }).status === 501 ? tAccess("access.off") : err instanceof Error ? err.message : String(err) };
  }
}

/** EPIC-P97 T97.6: Zugangs-Datei, Inventar und offene Hinweise laden; `scan` liest das Inventar neu. */
export function useAccessData() {
  const accessFrame = useAccessFrame();
  const api = accessFrame.api;
  const [file, setFile] = useState<Loaded<AccessState>>(empty);
  const [inventory, setInventory] = useState<Loaded<AccessInventory>>(empty);
  const [notices, setNotices] = useState<AccessNotice[]>([]);
  const [busy, setBusy] = useState(false);

  const refresh = async () => {
    const [nextFile, nextInventory] = await Promise.all([load(api.accessState), load(api.accessInventory)]);
    setFile(nextFile);
    setInventory(nextInventory);
    await api
      .notifications(0)
      .then((page) => setNotices(page.items.filter((n) => n.kind === "access.needed" || n.kind === "access.secret_seen")))
      .catch(() => undefined);
  };
  useEffect(() => {
    void refresh();
  }, []);

  const scan = async () => {
    setBusy(true);
    try {
      setInventory({ data: await api.accessScan(), cachedAt: null, error: "" });
    } catch (err) {
      setInventory((old) => ({ ...old, error: err instanceof Error ? err.message : String(err) }));
    }
    setBusy(false);
  };

  return { file, inventory, notices, busy, scan };
}
