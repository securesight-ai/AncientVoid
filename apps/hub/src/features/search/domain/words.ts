/**
 * Wörter für die Gesprächssuche (ADR-0191): zerlegen, vereinheitlichen, auf den Wortstamm bringen.
 * Rein und ohne Index prüfbar. Deutsch zuerst, Englisch läuft mit denselben Endungen mit.
 */

/** Ein Wort im Text: `form` zum Vergleichen, `at`/`len` zum Markieren im Original. */
export interface Word {
  form: string;
  at: number;
  len: number;
}

/** Kleinschreibung ohne Akzente: „Größe“ und „grosse“ werden gleich. */
function normalizeWord(word: string): string {
  return word.toLowerCase().replace(/ß/g, "ss").normalize("NFD").replace(/\p{M}+/gu, "");
}

const WORD = /[\p{L}\p{N}]+/gu;
/** „Lösch-Knopf“ steht zusätzlich als „loschknopf“ im Index: So findet ihn auch, wer ihn zusammenschreibt. */
const HYPHENATED = /[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)+/gu;

export function wordsOf(text: string): Word[] {
  const words: Word[] = [];
  for (const hit of text.matchAll(WORD)) words.push({ form: normalizeWord(hit[0]), at: hit.index, len: hit[0].length });
  for (const hit of text.matchAll(HYPHENATED)) words.push({ form: normalizeWord(hit[0].replace(/-/g, "")), at: hit.index, len: hit[0].length });
  return words;
}

/**
 * Wortstamm nach dem Verfahren CISTEM (Weißweiler/Fraser 2017), ohne dessen Lautzeichen: „Nachrichten“ und „Nachricht“,
 * „gelöscht“ und „löschen“ fallen zusammen. Der Stamm ist nur ein Schlüssel und wird nie gezeigt.
 */
export function stemOf(form: string): string {
  let stem = form.length > 6 && form.startsWith("ge") ? form.slice(2) : form;
  while (stem.length > 3) {
    if (stem.length > 5 && /(?:em|er|nd)$/.test(stem)) stem = stem.slice(0, -2);
    else if (/[tesn]$/.test(stem)) stem = stem.slice(0, -1);
    else break;
  }
  return stem;
}

const setOf = (words: string): ReadonlySet<string> => new Set(words.split(/\s+/).filter(Boolean).map(normalizeWord));

/** Tragen nichts zur Suche bei: „wo war das nochmal mit den …“. */
const FILLER = setOf(`
  ab aber alle allem allen alles als also am an andere anderen auch auf aus bei beim bin bis bitte da dabei dafür damit dann das dass dein deine dem den denn
  der des dessen dich die dies diese diesem diesen dieser dieses dir doch dort du durch ein eine einem einen einer eines er es etwas euch euer für gab
  gegen ging gibt habe haben hab hast hat hatte hatten hattest hier ich ihm ihn ihnen ihr ihre im in ins irgendwas irgendwo irgendwie ist ja je jede jeder jedes jetzt kann
  kannst kein keine konnte könnte machen man mal mein meine meinem meinen meiner mich mir mit nach nicht noch nochmal nochmals nun nur ob oder ohne per pro schon sehr sein seine
  sich sie sind so soll sollte sollen über um und uns unser unsere unter vom von vor wann war waren warum was welche welchem welchen welcher welches wem wen wenn wer
  werden wie wieder wir wird wo wollen wollte wollten worum würde zu zum zur zwischen
  a about all also an and any are as at be been but by can could did do does for from had has have how i if in into is it its just me my of on or our
  she should so some that the their them then there these they this those to us was we were what when where which who why will with would you your
`);

/** Reden über das Gespräch statt über seinen Inhalt. Zählt nur, wenn sonst nichts dasteht. */
const ABOUT_CHATS = setOf(`
  chat chats gespräch gespräche gesprächs unterhaltung unterhaltungen sitzung sitzungen verlauf nachricht frage fragen gefragt fragte antwort antworten geantwortet geredet reden
  gesprochen sprachen besprochen geschrieben geschickt gesagt gesucht gemacht erzählt thema themen sache ding neulich damals letztens
  conversation conversations session sessions message messages asked question questions answer answers talked discussed said wrote thread topic
`);

export interface QueryWords {
  /** Danach wird gesucht, in der Reihenfolge der Eingabe und je Stamm einmal. */
  terms: string[];
  /** Reden über Gespräche; hilft nur beim Sortieren. */
  hints: string[];
  /** Das letzte Wort wird vielleicht noch getippt: Es darf auch als kurzer Wortanfang zählen. */
  open: boolean;
}

export function queryWords(query: string): QueryWords {
  const open = /[\p{L}\p{N}]$/u.test(query);
  const all = [...query.matchAll(WORD)].map((hit) => normalizeWord(hit[0]));
  const content = all.filter((form, i) => !FILLER.has(form) && (form.length > 1 || /\d/.test(form) || (open && i === all.length - 1)));
  const strong = content.filter((form) => !ABOUT_CHATS.has(form));
  const picked = strong.length > 0 ? strong : content;
  const stems = new Set<string>();
  const terms = picked.filter((form) => {
    const stem = stemOf(form);
    if (stems.has(stem)) return false;
    stems.add(stem);
    return true;
  });
  const hints = strong.length > 0 ? content.filter((form) => ABOUT_CHATS.has(form)) : [];
  return { terms, hints, open: open && terms.length > 0 && terms.at(-1) === all.at(-1) };
}
