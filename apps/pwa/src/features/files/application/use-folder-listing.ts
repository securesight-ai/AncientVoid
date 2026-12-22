import { useEffect, useState } from "preact/hooks";
import type { TreeListing } from "@ancientvoid/contracts";
import type { FilesApi } from "./ports.ts";

const REVALIDATE_MS = 5000;

/** Kinder eines Ordners, seitenweise (ADR-0058 §2); der geöffnete Ordner wird gezielt revalidiert, ohne Watch-Abhängigkeit. */
export function useFolderListing(api: FilesApi, target: string, path: string, showIgnored: boolean) {
  const [pages, setPages] = useState<TreeListing[]>([]);
  const [error, setError] = useState("");
  const load = (offset: number, fresh: boolean) =>
    api
      .codeTree(target, path, offset, showIgnored)
      .then((l) => {
        setError("");
        setPages((prev) => (fresh ? [l] : [...prev, l]));
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Ordner nicht lesbar"));
  useEffect(() => {
    setPages([]);
    void load(0, true);
  }, [target, path, showIgnored]);
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible" && pages.length <= 1) void load(0, true);
    }, REVALIDATE_MS);
    return () => clearInterval(timer);
  }, [target, path, showIgnored, pages.length]);
  return { pages, error, load };
}
