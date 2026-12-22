import { useEffect, useState } from "preact/hooks";
import type { ProjectFile, SearchClient } from "./ports.ts";

/** Lädt ein Dokument des Projekts für die Dokumentansicht; `error` ist gesetzt, wenn es nicht lädt. */
export function useDocFile(api: SearchClient, project: string, path: string) {
  const [file, setFile] = useState<ProjectFile | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let alive = true;
    setFile(null);
    setError("");
    api
      .searchFile(project, path)
      .then((f) => alive && setFile(f))
      .catch((err) => alive && setError(err instanceof Error ? err.message : "Dokument konnte nicht geladen werden"));
    return () => {
      alive = false;
    };
  }, [project, path]);
  return { file, error };
}
