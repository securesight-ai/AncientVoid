import { useEffect, useState } from "preact/hooks";
import type { ReportChoices } from "@ancientvoid/contracts";
import { useSettingsFrame } from "../application/frame-context.ts";
import { tSettings } from "../i18n.ts";

export function useReportSettings() {
  const { api } = useSettingsFrame();
  const [data, setData] = useState<ReportChoices | null>(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState(false);
  async function load(id?: string) {
    setBusy(true);
    setError(false);
    setStatus("");
    try {
      if (id !== undefined) await api.selectReport(id || null);
      setData(await api.reportChoices());
    } catch {
      setError(true);
      setData(null);
    } finally { setBusy(false); }
  }
  useEffect(() => { void load(); }, [api]);
  async function probe() {
    setBusy(true);
    setError(false);
    setStatus("");
    try {
      const result = await api.probeReport();
      if (result.id !== data?.selected) return await load();
      setStatus((result.httpStatus ? "HTTP " + result.httpStatus : tSettings("settings.report_down")) + " · " + result.at);
    } catch {
      setError(true);
      setData(null);
    } finally { setBusy(false); }
  }
  return { data, busy, error, status, load, probe };
}
