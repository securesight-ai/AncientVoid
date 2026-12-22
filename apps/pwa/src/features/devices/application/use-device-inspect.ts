import { useEffect, useState } from "preact/hooks";
import { useDevicesFrame } from "./frame-context.ts";

/** Logcat laden, auf Wunsch alle 10 s (nur sichtbar und online). */
export function useDeviceLogs(serial: string) {
  const { api } = useDevicesFrame();
  const [text, setText] = useState("");
  const [meta, setMeta] = useState<{ truncated: boolean; at: string } | null>(null);
  const [auto, setAuto] = useState(false);
  const [error, setError] = useState("");
  const load = () => api.deviceLogs(serial).then((r) => { setText(r.text); setMeta({ truncated: r.truncated, at: r.at }); }).catch((e) => setError(e instanceof Error ? e.message : "Logs nicht lesbar"));
  useEffect(() => {
    if (!auto) return;
    const t = setInterval(() => { if (navigator.onLine && document.visibilityState === "visible") void load(); }, 10_000);
    return () => clearInterval(t);
  }, [auto, serial]);
  return { text, meta, auto, setAuto, error, load: () => void load() };
}

/** Accessibility-Baum auf Abruf laden. */
export function useDeviceTree(serial: string) {
  const { api } = useDevicesFrame();
  const [xml, setXml] = useState("");
  const [error, setError] = useState("");
  const [at, setAt] = useState("");
  const load = () => void api.deviceTree(serial).then((t) => { setXml(t); setAt(new Date().toISOString()); setError(""); }).catch((e) => setError(e instanceof Error ? e.message : "Baum nicht lesbar"));
  return { xml, at, error, load };
}
