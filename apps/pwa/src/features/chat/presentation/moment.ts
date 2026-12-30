/** Chat-Fassade — ein Zeitstempel in Alltagssprache (kein ISO-Rohwert in der Fläche). */
export function shownAt(iso: string): string {
  const when = new Date(iso);
  if (Number.isNaN(when.getTime())) return "";
  return new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeStyle: "short" }).format(when);
}

/** „gerade eben / vor 3 Std. / am 24.12.“ — für die Verlaufsschublade. */
export function shownAgo(iso: string, now: number = Date.now()): string {
  const when = new Date(iso);
  if (Number.isNaN(when.getTime())) return "";
  const minutes = Math.round((now - when.getTime()) / 60_000);
  if (minutes < 1) return "gerade eben";
  if (minutes < 60) return `vor ${minutes} Min.`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `vor ${hours} Std.`;
  // Ein alter Fund ohne Jahr sähe aus wie einer aus diesem Dezember.
  const year = when.getFullYear() === new Date(now).getFullYear() ? {} : { year: "numeric" as const };
  return new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "short", ...year }).format(when);
}

/** Ein Zeitraum der Suche als Tage: „29. Dez.“ oder „21.–27. Dez.“; `to` zählt nicht mehr dazu. */
export function shownPeriod(from: Date, to: Date, now: number = Date.now()): string {
  const last = new Date(to.getTime() - 1);
  const thisYear = new Date(now).getFullYear();
  const year = from.getFullYear() === thisYear && last.getFullYear() === thisYear ? {} : { year: "numeric" as const };
  return new Intl.DateTimeFormat("de-DE", { weekday: from.toDateString() === last.toDateString() ? "short" : undefined, day: "numeric", month: "short", ...year }).formatRange(from, last);
}

/** Uhrzeit allein am selben Tag, sonst mit Datum — knapp genug für eine Blase. */
export function shownTime(iso: string, now: number = Date.now()): string {
  const when = new Date(iso);
  if (Number.isNaN(when.getTime())) return "";
  const clock = new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit" }).format(when);
  if (new Date(now).toDateString() === when.toDateString()) return clock;
  const year = when.getFullYear() === new Date(now).getFullYear() ? "2-digit" : "numeric";
  return `${new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", year }).format(when)} ${clock}`;
}
