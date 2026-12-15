import { useEffect, useState } from "preact/hooks";
import { type AdapterUsage } from "../domain/hub-dto.ts";
import { type RunEstimate, type SessionTokenTotals } from "../domain/session-dto.ts";
import type { SessionAwareApi } from "./ports.ts";

type Api = SessionAwareApi;

export function useSessionMetrics(api: Api, sessionId: string, adapter: string, status: string) {
  const [usage, setUsage] = useState<AdapterUsage | null>(null);
  const [quotaUsage, setQuotaUsage] = useState<AdapterUsage | null>(null);
  const [estimate, setEstimate] = useState<RunEstimate | null>(null);
  const [tokenTotals, setTokenTotals] = useState<SessionTokenTotals | null>(null);
  const [tokenRefresh, setTokenRefresh] = useState(0);
  const [contextWindow, setContextWindow] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  // T1.6-4: claude's result line is the one real source for both costUsd
  // and tokensEst (ADR-0006) — reusing capabilities().cost as the signal
  // for "this adapter's Bericht numbers are real" avoids inventing a
  // second capability flag for data that already arrives together.
  const [reportNumbersReal, setReportNumbersReal] = useState(false);

  useEffect(() => {
    if (status !== "working") return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [status]);

  useEffect(() => {
    let alive = true;
    const load = () =>
      api
        .adapterUsage(adapter)
        .then((u) => alive && setQuotaUsage(u))
        .catch(() => undefined);
    void load();
    const timer = setInterval(() => void load(), 15_000);
    return () => {
      alive = false;
      clearInterval(timer);
      clearInterval(timer);
    };
  }, [adapter, api]);

  // T21.3: measured turns of the same adapter/model — fetched when a turn starts, never guessed client-side.
  useEffect(() => {
    if (status !== "working") return;
    let alive = true;
    api
      .runEstimate(sessionId)
      .then((e) => alive && setEstimate(e))
      .catch(() => alive && setEstimate(null));
    return () => {
      alive = false;
    };
  }, [api, sessionId, status === "working"]);

  useEffect(() => setTokenTotals(null), [sessionId]);
  useEffect(() => {
    let alive = true;
    api
      .sessionTokens(sessionId)
      .then((t) => alive && setTokenTotals(t))
      .catch(() => alive && setTokenTotals(null));
    return () => {
      alive = false;
    };
  }, [api, sessionId, tokenRefresh, status]);
  // Die Zahlen waechst mit jedem Modell-Aufruf. Nachgeladen wird alle 10 s, nicht pro
  // Ereignis: der Hub geiht dafuer durch die ganze Historie (K2). Still stehende
  // Sessions holen einmal. `status` in den Deps oben: eine beim Mount geladene
  // Bilanz ist oft noch vor dem Zug-Ende geholt (alle null) — ohne Nachladen beim
  // Übergang zu idle stünde sie für immer da (BUG-0185).
  useEffect(() => {
    if (status !== "working") return;
    const timer = setInterval(() => setTokenRefresh((n) => n + 1), 10_000);
    return () => clearInterval(timer);
  }, [status]);

  return {
    usage,
    setUsage,
    quotaUsage,
    estimate,
    tokenTotals,
    tokenRefresh,
    setTokenRefresh,
    contextWindow,
    setContextWindow,
    now,
    reportNumbersReal,
    setReportNumbersReal,
  };
}
