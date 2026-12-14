/** P101 T101.12: Dateibaum-Öffnungen ohne globale CustomEvents. */

export type FilesOpenRoot = { kind: "project"; path: string; label: string };
export type FilesOpenPath = {
  sessionId: string;
  path: string;
  hostId?: string | null;
  sha?: string;
};

const rootListeners = new Set<(detail: FilesOpenRoot) => void>();
const pathListeners = new Set<(detail: FilesOpenPath) => void>();

export function subscribeFilesOpenRoot(fn: (detail: FilesOpenRoot) => void): () => void {
  rootListeners.add(fn);
  return () => {
    rootListeners.delete(fn);
  };
}

export function subscribeFilesOpenPath(fn: (detail: FilesOpenPath) => void): () => void {
  pathListeners.add(fn);
  return () => {
    pathListeners.delete(fn);
  };
}

export function requestFilesOpenRoot(detail: FilesOpenRoot): void {
  for (const fn of rootListeners) fn(detail);
}

export function requestFilesOpenPath(detail: FilesOpenPath): void {
  for (const fn of pathListeners) fn(detail);
}
