import { useEffect, useRef, useState } from "preact/hooks";
import type { StudioState } from "@ancientvoid/contracts";
import type { StudioRequest } from "./ports.ts";

/** Stand, Filmliste und Panel-Aktionen; der Stand wird alle drei Sekunden gelesen. */
export function useStudio(request: StudioRequest) {
  const [state, setState] = useState<StudioState | null>(null);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [films, setFilms] = useState<string[]>([]);
  const [revision, setRevision] = useState(0);
  const [cut, setCut] = useState(0);
  const cutting = useRef(false);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let timer: ReturnType<typeof setTimeout>;
    let loaded = false;
    async function poll() {
      try {
        if (!loaded) {
          const list: string[] = await (await request("filme", { signal })).json();
          if (!signal.aborted) setFilms(list);
          loaded = true;
        }
        const data: StudioState = await (await request("stand", { signal })).json();
        if (!signal.aborted) {
          if (cutting.current && !data.busy) {
            cutting.current = false;
            setCut((n) => n + 1);
          }
          setState(data);
        }
      } catch {
        if (!signal.aborted) setState(null);
      }
      if (!signal.aborted) timer = setTimeout(poll, 3000);
    }
    void poll();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [request, revision]);

  async function run(action: string) {
    setPending(true);
    setFailed(false);
    try {
      await request(action, { method: "POST" });
      setRevision((n) => n + 1);
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }
  /** Nach einer Änderung neu lesen; `film` wartet auf das Ende des Auftrags und lädt dann den Film neu. */
  function refresh(film: boolean) {
    cutting.current = film;
    setRevision((n) => n + 1);
  }
  return { state, pending, failed, films, cut, run, refresh };
}

/** Große Dateien erst auf Wunsch übertragen. Beim Wechsel die Blob-URL wieder freigeben. */
export function useStudioPreview(request: StudioRequest, id: string) {
  const [load, setLoad] = useState(false);
  const [url, setUrl] = useState("");
  const [article, setArticle] = useState("");
  const [error, setError] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let objectUrl = "";
    async function read() {
      if (id && !load) {
        const text = await (await request("artikel/" + id, { signal })).text();
        if (!signal.aborted) setArticle(text);
        return;
      }
      const path = id ? "clip/" + id : load ? "film" : "poster";
      const blob = await (await request(path, { signal })).blob();
      if (!signal.aborted) setUrl((objectUrl = URL.createObjectURL(blob)));
    }
    void read().catch(() => {
      if (!signal.aborted) setError(true);
    });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [request, id, load]);
  function toggle() {
    setError(false);
    setUrl("");
    setLoad(!load);
  }
  function copy() {
    void navigator.clipboard.writeText(article).then(() => setCopied(true), () => setError(true));
  }
  return { load, url, article, error, copied, toggle, copy };
}
