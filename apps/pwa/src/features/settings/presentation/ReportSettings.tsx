import { Button, Select } from "../../../shared/ui/index.ts";
import { useReportSettings } from "../application/use-report-settings.ts";
import { tSettings } from "../i18n.ts";

export function ReportSettings() {
  const { data, busy, error, status, load, probe } = useReportSettings();
  return <fieldset>
    <legend>{tSettings("settings.report_title")}</legend>
    <p class="dim">{tSettings("settings.report_config")}</p>
    {data && <Select label={tSettings("settings.report_title")} value={data.selected ?? ""} disabled={busy}
      options={[{ value: "", label: tSettings("settings.report_none") }, ...data.choices.map(({ id, kind }) => ({ value: id, label: kind.toUpperCase() + " · " + id }))]}
      onChange={(id) => void load(id)} />}
    {error && <p role="alert">{tSettings("settings.report_error")}</p>}
    {(error || data?.selected) && <Button disabled={busy} onClick={() => data ? probe() : load()}>{tSettings("settings.report_check")}</Button>}
    {!busy && data?.reportsUrl && <a href={data.reportsUrl} target="_blank" rel="noreferrer">{tSettings("settings.report_open")}</a>}
    {status && <p role="status">{status}</p>}
  </fieldset>;
}
