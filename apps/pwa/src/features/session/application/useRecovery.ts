import { type HarnessFeatures } from "../domain/hub-dto.ts";
import { useEffect, useState } from "preact/hooks";
import type { RefObject } from "preact";
import type { SessionAwareApi } from "./ports.ts";
import { useSessionFrame } from "./frame-context.ts";

type Api = SessionAwareApi;

export function useRecovery(
  api: Api,
  tailRef: RefObject<HTMLDivElement | null>,
): {
  recoveryHandover: boolean;
  setRecoveryHandover: (v: boolean | ((p: boolean) => boolean)) => void;
  adapterResume: { argv: string[]; ref: "native" | "token"; hub?: true } | undefined;
  setAdapterResume: (v: { argv: string[]; ref: "native" | "token"; hub?: true } | undefined) => void;
  queueTick: number;
  setQueueTick: (v: number | ((n: number) => number)) => void;
  features: HarnessFeatures | null;
  setFeatures: (v: HarnessFeatures | null) => void;
  hostNames: Map<string, string>;
  copyFlash: boolean;
} {
  const sessionFrame = useSessionFrame();
  const [recoveryHandover, setRecoveryHandover] = useState(false);
  const [copyFlash, setCopyFlash] = useState(false);
  const [hostNames, setHostNames] = useState<Map<string, string>>(new Map());
  const [adapterResume, setAdapterResume] = useState<
    { argv: string[]; ref: "native" | "token"; hub?: true } | undefined
  >(undefined);
  const [features, setFeatures] = useState<HarnessFeatures | null>(null);
  const [queueTick, setQueueTick] = useState(0);

  // Markieren → Auto-Zwischenablage (Nutzer-Anforderung 2026-10-30)
  useEffect(() => {
    let flashTimer: number | undefined;
    const onUp = (ev: PointerEvent) => {
      const el = tailRef.current;
      const sel = window.getSelection();
      const text = sel?.toString() ?? "";
      if (!(ev.target instanceof Node) || !el?.contains(ev.target)) return;
      if (!el || !sel || !text.trim() || !el.contains(sel.anchorNode)) return;
      // BUG-0107: transient abgelehntes writeText wurde still geschluckt — der Flash ist
      // der Beleg fürs Kopieren, ein Einzel-Retry gehört dazu. ADR-0090: ohne Clipboard-API
      // bleibt die Auswahl trotzdem eine Stufe in der Ablage — nie still verloren.
      void sessionFrame.shell.copyIntoShelf(text, "markierung").then((ok) => {
        if (!ok) return;
        setCopyFlash(true);
        window.clearTimeout(flashTimer);
        flashTimer = window.setTimeout(() => setCopyFlash(false), 1200);
      });
    };
    document.addEventListener("pointerup", onUp);
    return () => {
      document.removeEventListener("pointerup", onUp);
      window.clearTimeout(flashTimer);
    };
  }, [tailRef]);

  useEffect(() => {
    let alive = true;
    api
      .fleet()
      .then((overview) => {
        if (!alive) return;
        const names = new Map<string, string>();
        for (const host of overview.hosts)
          names.set(host.hostId, host.label ?? host.hostId.slice(0, 8));
        setHostNames(names);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [api]);

  return {
    recoveryHandover,
    setRecoveryHandover,
    adapterResume,
    setAdapterResume,
    queueTick,
    setQueueTick,
    features,
    setFeatures,
    hostNames,
    copyFlash,
  };
}
