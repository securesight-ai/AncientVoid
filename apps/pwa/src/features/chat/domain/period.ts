/**
 * Zeitangaben in der Gesprächssuche (ADR-0191): „gestern“, „letzte Woche“, „im November“, „28.12.“.
 *
 * Gerechnet wird in der Zeitzone des Lesenden, darum hier und nicht im Hub. Was keine klare Zeitangabe ist, bleibt ein
 * Suchwort: „Montag“ allein kann auch ein Thema sein, „am Montag“ nicht.
 */
export interface ChatPeriod {
  /** Die Worte des Menschen, so wie sie dastehen. */
  phrase: string;
  from: Date;
  /** Ausschließlich. */
  to: Date;
}

type Span = readonly [from: Date, to: Date];
type Rule = readonly [pattern: string, span: (parts: readonly (string | undefined)[], today: Date) => Span | null];

const day = (at: Date, offset: number): Date => new Date(at.getFullYear(), at.getMonth(), at.getDate() + offset);
const month = (at: Date, offset: number): Date => new Date(at.getFullYear(), at.getMonth() + offset, 1);
const monday = (at: Date): Date => day(at, -((at.getDay() + 6) % 7));
const one = (at: Date): Span => [at, day(at, 1)];

const DAYS = ["sonntag|sunday", "montag|monday", "dienstag|tuesday", "mittwoch|wednesday", "donnerstag|thursday", "freitag|friday", "samstag|sonnabend|saturday"];
const MONTHS = ["januar|jänner|january", "februar|february", "märz|march", "april", "mai|may", "juni|june", "juli|july", "august", "september", "oktober|october", "november", "dezember|december"];
const NUMBERS = ["", "eine[mnr]?|one|an?", "zwei|two", "drei|three", "vier|four", "fünf|five", "sechs|six", "sieben|seven", "acht|eight", "neun|nine", "zehn|ten"];

const anyOf = (list: readonly string[]): string => list.filter(Boolean).join("|");
const indexIn = (list: readonly string[], word: string): number => list.findIndex((forms) => forms !== "" && new RegExp(`^(?:${forms})$`, "iu").test(word));
const countOf = (word: string): number => (/^\d+$/.test(word) ? Number(word) : indexIn(NUMBERS, word));

const COUNT = `(\\d{1,3}|${anyOf(NUMBERS)})`;
/** „gestern Abend“: Genauer als der Tag wird nicht gesucht. */
const PART = "(?: (?:früh|morgen|vormittag|mittag|nachmittag|abend|nacht|morning|afternoon|evening|night))?";
const LAST = "(?:letzte[mnrs]?|vergangene[mnrs]?|vorige[mnrs]?|last|past)";
const THIS = "(?:diese[mnrs]?|this)";
const IN = "(?:in der |in den |in the |im |in |during )?";

/** Ein Datum ohne Jahr meint das letzte, das schon war. Tage, die es nicht gibt, sind keine. */
function dated(dayOf: number, monthOf: number, year: string | undefined, today: Date): Span | null {
  const full = year === undefined ? today.getFullYear() : Number(year.length === 2 ? `20${year}` : year);
  const at = new Date(full, monthOf, dayOf);
  if (at.getMonth() !== monthOf || at.getDate() !== dayOf) return null;
  return one(year === undefined && at > today ? new Date(full - 1, monthOf, dayOf) : at);
}

function inMonth(name: string, year: string | undefined, today: Date): Span {
  const index = indexIn(MONTHS, name);
  const full = year === undefined ? today.getFullYear() - (index > today.getMonth() ? 1 : 0) : Number(year);
  return [new Date(full, index, 1), new Date(full, index + 1, 1)];
}

/** „vor zwei Wochen“ ist selten auf den Tag genau gemeint. */
function ago(count: number, unit: string, today: Date): Span {
  const [days, slack] = /^(?:tag|day)/i.test(unit) ? [count, count > 2 ? 1 : 0] : /^(?:woche|week)/i.test(unit) ? [count * 7, 3] : [count * 30, 15];
  return [day(today, -days - slack), day(today, -days + slack + 1)];
}

function lastOnes(count: number, unit: string, today: Date): Span {
  const from = /^(?:tag|day)/i.test(unit) ? day(today, -count) : /^(?:woche|week)/i.test(unit) ? day(today, -count * 7) : new Date(today.getFullYear(), today.getMonth() - count, today.getDate());
  return [from, day(today, 1)];
}

const UNIT = "(tag(?:e|en)?|wochen?|monat(?:e|en)?|days?|weeks?|months?)";

/** Die erste passende Regel gilt; die genaueren stehen vorn. */
const RULES: readonly Rule[] = [
  [`(?:vorgestern|(?:the )?day before yesterday)${PART}`, (_, today) => one(day(today, -2))],
  [`(?:gestern|yesterday|last night)${PART}`, (_, today) => one(day(today, -1))],
  [`(?:heute|today|this morning|tonight)${PART}`, (_, today) => one(today)],
  [`(?:vor (?:ein paar|einigen|wenigen) tagen|(?:a few|some) days ago)`, (_, today) => [day(today, -7), today]],
  [`(?:vor ${COUNT} ${UNIT}|${COUNT} ${UNIT} ago)`, ([a, b, c, d], today) => ago(countOf((a ?? c)!), (b ?? d)!, today)],
  [`(?:in den |in the |die |der |the )?${LAST} ${COUNT} ${UNIT}`, ([count, unit], today) => lastOnes(countOf(count!), unit!, today)],
  [`(?:in den |in the |die |der |the )?${LAST} (?:tagen?|days)`, (_, today) => lastOnes(7, "tag", today)],
  [`${IN}${THIS} (?:woche|week)`, (_, today) => [monday(today), day(monday(today), 7)]],
  [`${IN}${LAST} (?:woche|week)`, (_, today) => [day(monday(today), -7), monday(today)]],
  [`${IN}${THIS} (?:monats?|month)`, (_, today) => [month(today, 0), month(today, 1)]],
  [`${IN}${LAST} (?:monats?|month)`, (_, today) => [month(today, -1), month(today, 0)]],
  [`${IN}(?:${THIS} (?:jahr|year))`, (_, today) => [new Date(today.getFullYear(), 0, 1), new Date(today.getFullYear() + 1, 0, 1)]],
  [`${IN}(?:${LAST} (?:jahr|year))`, (_, today) => [new Date(today.getFullYear() - 1, 0, 1), new Date(today.getFullYear(), 0, 1)]],
  [`(?:am |vom |on )?(\\d{1,2})\\.\\s*(${anyOf(MONTHS)})(?: (\\d{4}))?`, ([d, name, year], today) => dated(Number(d), indexIn(MONTHS, name!), year, today)],
  [`(?:am |vom |on )?(\\d{1,2})\\.\\s*(\\d{1,2})\\.(?:(\\d{2})|\\s*(\\d{4}))?`, ([d, m, short, full], today) => dated(Number(d), Number(m) - 1, short ?? full, today)],
  [`(?:am |vom |on )?(\\d{4})-(\\d{2})-(\\d{2})`, ([year, m, d], today) => dated(Number(d), Number(m) - 1, year, today)],
  [`(?:im |in |vom )(${anyOf(MONTHS)})(?: (\\d{4}))?`, ([name, year], today) => inMonth(name!, year, today)],
  [`(${anyOf(MONTHS)}) (\\d{4})`, ([name, year], today) => inMonth(name!, year, today)],
  [`(?:(?:am|on) (?:${LAST} )?|${LAST} )(${anyOf(DAYS)})${PART}`, ([name], today) => one(day(today, -(((today.getDay() - indexIn(DAYS, name!) + 6) % 7) + 1)))],
];

/** Ganze Worte; ein Punkt oder eine Ziffer davor oder danach gehört zu einer Zahl wie „3.12.1“. */
const COMPILED = RULES.map(([pattern, span]) => [new RegExp(`(?<![\\p{L}\\p{N}.-])${pattern.replaceAll(" ", "\\s+")}(?![\\p{L}\\p{N}])`, "iu"), span] as const);

/** Die Zeitangabe aus der Anfrage lösen; `rest` ist, wonach darin gesucht wird. */
export function readPeriod(text: string, now: Date): { rest: string; period: ChatPeriod | null } {
  const today = day(now, 0);
  for (const [pattern, span] of COMPILED) {
    const hit = pattern.exec(text);
    const found = hit && span(hit.slice(1), today);
    if (!found) continue;
    const rest = `${text.slice(0, hit.index)} ${text.slice(hit.index + hit[0].length)}`.replace(/\s+/g, " ").trim();
    return { rest, period: { phrase: hit[0], from: found[0], to: found[1] } };
  }
  return { rest: text, period: null };
}
