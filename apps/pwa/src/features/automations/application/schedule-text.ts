import type { AutomationInfo } from "@ancientvoid/contracts";
import { fmtDate, fmtDateTime } from "../../../shared/i18n/format.ts";
import { tAutomations } from "../i18n.ts";

const PRESET = { hourly: "automations.hourly", daily: "automations.daily", weekly: "automations.weekly", weekday: "automations.weekdays_short" } as const;
/** 4. Januar 2026 ist ein Sonntag: Tag 0 wie im Cron. */
const dayName = (day: number) => fmtDate(new Date(Date.UTC(2026, 0, 4 + day, 12)), { weekday: "short", timeZone: "UTC" });

export function scheduleText(info: AutomationInfo): string {
  const s = info.definition.schedule;
  if (s.kind === "preset") {
    const days = s.preset === "weekly" && s.weekdays?.length ? ` ${s.weekdays.map(dayName).join(", ")}` : "";
    return `${tAutomations(PRESET[s.preset])}${days}${s.localTime ? ` ${s.localTime}` : ""} (${s.timezone})`;
  }
  if (s.kind === "event") return s.event === "bug_created" ? "bei neuem Bug" : "bei rotem Pflicht-Check auf main";
  return `${s.cron} (${s.timezone})`;
}

/** Ein Termin in der Zone des Plans, nie in der des Geräts: „Mo., 29.12., 08:00 MEZ“. */
export function occurrenceText(utc: string, timezone: string): string {
  return fmtDateTime(utc, { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: timezone, timeZoneName: "short" });
}
