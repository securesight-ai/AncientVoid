import { useEffect, useRef, useState } from "preact/hooks";
import type { ArtifactRef } from "@ancientvoid/contracts";

/**
 * Die Großansicht einer Ergebnis-Karte. Sie zeigt die Objekt-URL der Karte; gibt die Karte sie über
 * `release` ab, während die Ansicht offen ist, wird sie erst beim Schließen freigegeben.
 */
export function useArtifactLightbox() {
  const [shown, setShown] = useState<{ artifact: ArtifactRef; url: string } | null>(null);
  const inUse = useRef<{ url: string; abandoned: boolean } | null>(null);
  const letGo = () => {
    if (inUse.current?.abandoned) URL.revokeObjectURL(inUse.current.url);
    inUse.current = null;
  };
  useEffect(() => letGo, []);
  return {
    shown,
    show: (artifact: ArtifactRef, url: string) => {
      letGo();
      inUse.current = { url, abandoned: false };
      setShown({ artifact, url });
    },
    close: () => {
      letGo();
      setShown(null);
    },
    release: (url: string) => {
      if (inUse.current?.url === url) inUse.current.abandoned = true;
      else URL.revokeObjectURL(url);
    },
  };
}
