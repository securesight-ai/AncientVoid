/**
 * Öffnungszeiten aus Kartendaten lesen („Mo-Fr 11:00-22:00; Sa,Su 12:00-24:00; We off“). Verstanden werden Wochentage und
 * Uhrzeiten; alles andere (Saison, Feiertage, „nach Vereinbarung“) bleibt unbekannt, statt falsch „geöffnet“ zu melden.
 */
export interface OpenState {
  open: "open" | "closed" | "unknown";
  hours: string | null;
}

/** Ortszeit am Gerät, von Zeitzonen unabhängig: Wochentag 0 = Montag, Minuten seit Mitternacht. */
export interface LocalTime {
  day: number;
  minute: number;
}

const DAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const DAY_MIN = 24 * 60;
const RULE = /^(?:((?:Mo|Tu|We|Th|Fr|Sa|Su|PH|SH)(?:\s*[-,]\s*(?:Mo|Tu|We|Th|Fr|Sa|Su|PH|SH))*)\s*:?\s+)?(off|closed|24\/7|\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2}\+?(?:\s*,\s*\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2}\+?)*)$/i;

type Span = readonly [from: number, to: number];

function daysOf(text: string | undefined): number[] {
  if (text === undefined) return [0, 1, 2, 3, 4, 5, 6];
  return text.split(",").flatMap((part) => {
    const [from, to] = part.trim().split(/\s*-\s*/).map((day) => DAYS.findIndex((one) => one.toLowerCase() === day.toLowerCase()));
    if (from === undefined || from < 0) return [];
    if (to === undefined || to < 0) return [from];
    return Array.from({ length: ((to - from + 7) % 7) + 1 }, (_, i) => (from + i) % 7);
  });
}

function spansOf(text: string): Span[] {
  if (/^(off|closed)$/i.test(text)) return [];
  if (text === "24/7") return [[0, DAY_MIN]];
  return text.split(",").map((part) => {
    const [from, to] = part.replace("+", "").split("-").map((clock) => {
      const [hour, minute] = clock.trim().split(":").map(Number);
      return hour! * 60 + minute!;
    });
    // „18:00-02:00“ endet am nächsten Tag.
    return [from!, to! <= from! ? to! + DAY_MIN : to!];
  });
}

function weekOf(raw: string): Span[][] | null {
  const week: Span[][] = Array.from({ length: 7 }, () => []);
  // Eine spätere Regel ersetzt die frühere für ihre Tage. Ein Komma vor einem Wochentag trennt Regeln genauso.
  const rules = raw.split(";").flatMap((rule) => rule.split(/(?<=\d{2}:\d{2}\+?)\s*,\s*(?=(?:Mo|Tu|We|Th|Fr|Sa|Su|PH|SH)\b)/)).map((rule) => rule.trim()).filter(Boolean);
  for (const rule of rules) {
    const hit = RULE.exec(rule);
    if (!hit) return null;
    const spans = spansOf(hit[2]!);
    for (const day of daysOf(hit[1])) week[day] = spans;
  }
  return week;
}

const clock = (minute: number): string => `${String(Math.floor((minute % DAY_MIN) / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;

export function openState(raw: string | null | undefined, now: LocalTime): OpenState {
  if (!raw) return { open: "unknown", hours: null };
  const week = weekOf(raw);
  if (!week) return { open: "unknown", hours: raw.slice(0, 160) };
  const yesterday = week[(now.day + 6) % 7]!.map(([from, to]): Span => [from - DAY_MIN, to - DAY_MIN]);
  const today = [...yesterday, ...week[now.day]!];
  const current = today.find(([from, to]) => from <= now.minute && now.minute < to);
  if (current) return { open: "open", hours: week.every((spans) => spans.some(([from, to]) => to - from >= DAY_MIN)) ? "rund um die Uhr" : `bis ${clock(current[1])}` };
  const next = today.map(([from]) => from).filter((from) => from > now.minute).sort((a, b) => a - b)[0];
  return { open: "closed", hours: next === undefined ? "heute nicht mehr" : `öffnet ${clock(next)}` };
}

/** Ortszeit aus einem Zeitpunkt und dem Versatz, den das Gerät mitschickt („+01:00“). */
export function localTime(now: Date, deviceTime: string): LocalTime {
  const offset = /([+-])(\d{2}):(\d{2})$/.exec(deviceTime);
  const minutes = offset ? (offset[1] === "-" ? -1 : 1) * (Number(offset[2]) * 60 + Number(offset[3])) : 0;
  const there = new Date(now.getTime() + minutes * 60_000);
  return { day: (there.getUTCDay() + 6) % 7, minute: there.getUTCHours() * 60 + there.getUTCMinutes() };
}
