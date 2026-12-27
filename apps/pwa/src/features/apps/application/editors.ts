/** EPIC-P115 T115.4: laufende Editoren einer App — eingebundene Seiten dieses Fensters und offene eigene Fenster. */
export type EditorIndex = {
  /** Meldet eine eingebundene Seite; was die Rückgabe aufruft, meldet sie ab. */
  claim(appId: string): () => void;
  isRunning(appId: string): boolean;
};

export function createEditorIndex(windowId: (appId: string) => string | null): EditorIndex {
  const mounted = new Map<string, number>();
  return {
    claim(appId) {
      mounted.set(appId, (mounted.get(appId) ?? 0) + 1);
      return () => {
        const left = (mounted.get(appId) ?? 1) - 1;
        if (left > 0) mounted.set(appId, left);
        else mounted.delete(appId);
      };
    },
    isRunning(appId) {
      return (mounted.get(appId) ?? 0) > 0 || windowId(appId) !== null;
    },
  };
}
