import { useEffect, useRef, useState } from "preact/hooks";
import type { TreeListing } from "@ancientvoid/contracts";
import { useFilesFrame } from "./frame-context.ts";
import type { FilesApi } from "./ports.ts";

/** Jeder aufgeklappte Ordner fragt für sich — der Takt gilt also je Ordner. */
const REVALIDATE_MS = 15_000;
const DEADLINE_MS = 10_000;

const messageOf = (err: unknown) => (err instanceof Error ? err.message : "Ordner nicht lesbar");

/**
 * Kinder eines Ordners, seitenweise (ADR-0058 §2). Der geöffnete Ordner wird gezielt revalidiert, ohne
 * Watch-Abhängigkeit — nur solange man ihn sieht (`root` gehört an sein Element), und sofort, sobald man ihn wieder sieht.
 */
export function useFolderListing(api: FilesApi, target: string, path: string, showIgnored: boolean) {
  const { createPollLoop } = useFilesFrame();
  const root = useRef<HTMLUListElement>(null);
  const [pages, setPages] = useState<TreeListing[]>([]);
  const [error, setError] = useState("");
  /** Weiter geblättert: ab hier würde ein Auffrischen der ersten Seite die übrigen verwerfen. */
  const paged = useRef(false);

  useEffect(() => {
    let onScreen = true;
    const seen = () => onScreen && document.visibilityState !== "hidden";
    paged.current = false;
    setPages([]);
    const loop = createPollLoop(
      async (signal) => {
        try {
          const listing = await api.codeTree(target, path, 0, showIgnored, { signal });
          if (signal.aborted || paged.current) return;
          setError("");
          setPages((prev) => (prev.length === 1 && JSON.stringify(prev[0]) === JSON.stringify(listing) ? prev : [listing]));
        } catch (err) {
          if (!signal.aborted) setError(messageOf(err));
        }
      },
      () => (seen() && !paged.current ? REVALIDATE_MS : null),
      DEADLINE_MS,
    );
    loop.start();
    let was = seen();
    const onSight = () => {
      const is = seen();
      if (is && !was && !paged.current) void loop.restart();
      was = is;
    };
    document.addEventListener("visibilitychange", onSight);
    const observer =
      typeof IntersectionObserver === "undefined" || !root.current
        ? null
        : new IntersectionObserver((entries) => {
            onScreen = entries[entries.length - 1]!.isIntersecting;
            onSight();
          });
    if (observer && root.current) observer.observe(root.current);
    return () => {
      loop.stop();
      document.removeEventListener("visibilitychange", onSight);
      observer?.disconnect();
    };
  }, [api, target, path, showIgnored]);

  const loadMore = (offset: number) =>
    api
      .codeTree(target, path, offset, showIgnored)
      .then((listing) => {
        paged.current = true;
        setError("");
        setPages((prev) => [...prev, listing]);
      })
      .catch((err) => setError(messageOf(err)));
  return { root, pages, error, loadMore };
}
