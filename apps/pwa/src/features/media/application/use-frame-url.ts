import { useEffect, useState } from "preact/hooks";
import { useMediaFrame } from "./frame-context.ts";

/** Objekt-URL eines Schlüsselbilds; beim Wechsel oder Verschwinden zurückgegeben. `null`, solange sie lädt oder fehlschlug. */
export function useFrameUrl(jobId: string, file: string): string | null {
  const { media } = useMediaFrame();
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let url: string | null = null;
    void media
      .frameUrl(jobId, file)
      .then((u) => {
        url = u;
        setSrc(u);
      })
      .catch(() => setSrc(null));
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [jobId, file]);
  return src;
}
