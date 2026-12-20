/** P101 T101.12: Dateibaum-Öffnungen ohne globale CustomEvents — je App-Instanz. */

export type FilesOpenRoot = { kind: "project"; path: string; label: string };
export type FilesOpenPath = {
  sessionId: string;
  path: string;
  hostId?: string | null;
  sha?: string;
};

export function createOpenRequests() {
  const rootListeners = new Set<(detail: FilesOpenRoot) => void>();
  const pathListeners = new Set<(detail: FilesOpenPath) => void>();
  return {
    subscribeOpenRoot(fn: (detail: FilesOpenRoot) => void): () => void {
      rootListeners.add(fn);
      return () => {
        rootListeners.delete(fn);
      };
    },
    subscribeOpenPath(fn: (detail: FilesOpenPath) => void): () => void {
      pathListeners.add(fn);
      return () => {
        pathListeners.delete(fn);
      };
    },
    requestOpenRoot(detail: FilesOpenRoot): void {
      for (const fn of rootListeners) fn(detail);
    },
    requestOpenPath(detail: FilesOpenPath): void {
      for (const fn of pathListeners) fn(detail);
    },
  };
}
export type FilesOpenRequests = ReturnType<typeof createOpenRequests>;
