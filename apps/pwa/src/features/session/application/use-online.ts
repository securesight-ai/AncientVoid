import { useEffect, useState } from "preact/hooks";

/**
 * EPIC-P117: online oder nicht, live mit den Ereignissen des Browsers — eine Fläche sperrt ohne Verbindung
 * ihren Versand (ADR-0155 §5, K10). Kopie aus features/knowledge/application/use-online.ts.
 */
export function useOnline(): boolean {
  const [online, setOnline] = useState(typeof navigator === "undefined" ? true : navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    // Was sich zwischen Zeichnen und diesem Effekt geändert hat, meldet kein Ereignis mehr.
    setOnline(typeof navigator === "undefined" ? true : navigator.onLine);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  return online;
}
