/**
 * Alltagswörter → Merkmale der Kartendaten (OpenStreetMap). Steht ein Wort nicht hier, sucht der Hub es im Namen der Orte;
 * so findet „Kulti Kebab“ den Laden und nicht nur die Sorte.
 */
type Tag = readonly [key: string, values: string];

const FOOD = "restaurant|fast_food|cafe|food_court|biergarten|pub";
const cuisine = (values: string): readonly Tag[] => [["cuisine", values]];

const TABLE: readonly (readonly [words: string, tags: readonly Tag[]])[] = [
  ["döner|doener|kebab|kebap|dürüm", cuisine("kebab|doner|döner")],
  ["pizza|pizzeria", cuisine("pizza")],
  ["italiener|italienisch|pasta", cuisine("italian|pizza|pasta")],
  ["burger", cuisine("burger")],
  ["sushi|japaner|japanisch|ramen", cuisine("sushi|japanese|ramen")],
  ["chinese|chinesisch", cuisine("chinese")],
  ["asiate|asiatisch", cuisine("asian|chinese|thai|vietnamese|japanese|korean")],
  ["grieche|griechisch|gyros", cuisine("greek|gyros|souvlaki")],
  ["türke|türkisch", cuisine("turkish|kebab")],
  ["inder|indisch|curry", cuisine("indian|curry")],
  ["thai|thailändisch", cuisine("thai")],
  ["vietnamese|vietnamesisch|pho", cuisine("vietnamese|pho")],
  ["mexikaner|mexikanisch|tacos", cuisine("mexican|tex-mex|tacos")],
  ["steak|steakhaus", cuisine("steak")],
  ["fisch|fischrestaurant", cuisine("fish|seafood")],
  ["deutsch|gutbürgerlich|schnitzel", cuisine("german|regional|schnitzel")],
  ["vegan", [["diet:vegan", "yes|only"]]],
  ["vegetarisch", [["diet:vegetarian", "yes|only"]]],
  ["restaurant|restaurants|essen", [["amenity", "restaurant"]]],
  ["imbiss|fastfood|schnellimbiss|snack", [["amenity", "fast_food"]]],
  ["café|cafe|kaffee|coffee|frühstück|brunch", [["amenity", "cafe"]]],
  ["eis|eisdiele|eiscafé|eiscafe", [["amenity", "ice_cream"], ["cuisine", "ice_cream"], ["shop", "ice_cream"]]],
  ["bäcker|bäckerei|brötchen", [["shop", "bakery"]]],
  ["bar|bars|cocktail|cocktails", [["amenity", "bar"]]],
  ["kneipe|kneipen|pub|bier", [["amenity", "pub|bar"]]],
  ["biergarten", [["amenity", "biergarten"]]],
  ["club|disco|tanzen", [["amenity", "nightclub"]]],
  ["supermarkt|einkaufen|lebensmittel", [["shop", "supermarket"]]],
  ["kiosk|späti|trinkhalle", [["shop", "kiosk|convenience"]]],
  ["drogerie", [["shop", "chemist"]]],
  ["apotheke|apotheken", [["amenity", "pharmacy"]]],
  ["arzt|hausarzt|ärzte|arztpraxis", [["amenity", "doctors"]]],
  ["zahnarzt|zahnärzte", [["amenity", "dentist"]]],
  ["krankenhaus|notaufnahme|klinik", [["amenity", "hospital"]]],
  ["geldautomat|bankautomat|atm", [["amenity", "atm|bank"]]],
  ["bank|sparkasse", [["amenity", "bank"]]],
  ["tankstelle|tanken", [["amenity", "fuel"]]],
  ["ladesäule|ladestation", [["amenity", "charging_station"]]],
  ["parkplatz|parkhaus|parken", [["amenity", "parking"]]],
  ["toilette|toiletten|wc|klo", [["amenity", "toilets"]]],
  ["spielplatz|spielplätze", [["leisure", "playground"]]],
  ["park|grünanlage", [["leisure", "park|garden"]]],
  ["schwimmbad|freibad|hallenbad", [["leisure", "swimming_pool|water_park|sports_centre"]]],
  ["fitness|fitnessstudio|gym", [["leisure", "fitness_centre"]]],
  ["museum|museen", [["tourism", "museum|gallery"]]],
  ["sehenswürdigkeit|sehenswürdigkeiten", [["tourism", "attraction|museum|viewpoint"], ["historic", "castle|monument|city_gate"]]],
  ["hotel|hotels|übernachtung", [["tourism", "hotel|guest_house|hostel"]]],
  ["kino", [["amenity", "cinema"]]],
  ["theater", [["amenity", "theatre"]]],
  ["friseur|friseure", [["shop", "hairdresser"]]],
  ["post|postfiliale|paket", [["amenity", "post_office"]]],
  ["packstation|paketstation", [["amenity", "parcel_locker"]]],
  ["bahnhof", [["railway", "station|halt"]]],
  ["bücherei|bibliothek", [["amenity", "library"]]],
  ["buchhandlung|bücher", [["shop", "books"]]],
  ["baumarkt", [["shop", "doityourself|hardware"]]],
  ["blumen|blumenladen", [["shop", "florist"]]],
  ["fahrradladen|fahrradwerkstatt", [["shop", "bicycle"]]],
  ["polizei", [["amenity", "police"]]],
];

const plain = (word: string): string => word.toLowerCase().replace(/ß/g, "ss").normalize("NFD").replace(/\p{M}+/gu, "");
const BY_WORD = new Map(TABLE.flatMap(([words, tags]) => words.split("|").map((word) => [plain(word), tags] as const)));

/** Ohne Aussage über den Ort: „bester Döner in der Nähe“. */
const NOISE = new Set("gute guter gutes guten beste bester bestes besten geilster geilste geile leckere leckerer lecker günstige günstiger offene offener geöffnete nähe naehe hier in der die das den am im um ein eine einen und oder mit für zum zur nächste nächster nächstes nächsten".split(" ").map(plain));

/** Ein Suchwort, übersetzt für Overpass: jede Zeile ein Filter, die Treffer aller Zeilen zählen. */
export interface Wanted {
  filters: string[];
  /** true = steht in der Tabelle; false = gesucht wird nur im Namen. */
  known: boolean;
  /** Trägt dieser Ort den gesuchten Namen? */
  named: (name: string) => boolean;
}

/** Für den regulären Ausdruck im Overpass-Text: nur Buchstaben und Ziffern, alles andere ist „irgendein Zeichen“. */
const namePattern = (text: string): string => text.trim().replace(/[^\p{L}\p{N}]+/gu, ".*");

export function wantedOf(what: string): Wanted | null {
  const words = what.split(/[^\p{L}\p{N}-]+/u).filter((word) => word !== "" && !NOISE.has(plain(word)));
  if (words.length === 0) return null;
  const tags = words.flatMap((word) => BY_WORD.get(plain(word)) ?? []);
  // „Kulti Kebab“ ist ein Name mit einer Sorte darin: Nur wenn jedes Wort eine Sorte ist, zählt die Sorte.
  const known = words.every((word) => BY_WORD.has(plain(word)));
  const pattern = namePattern(words.join(" "));
  if (pattern.replaceAll(".*", "").length < 2) return null;
  const named = (name: string): boolean => new RegExp(pattern, "iu").test(name);
  if (!known) return { filters: [`["name"~"${pattern}",i]`], known: false, named };
  const food = tags.some(([key]) => key === "cuisine" || key.startsWith("diet:"));
  return {
    filters: [
      ...tags.map(([key, values]) => `["${key}"~"(^|;)(${values})(;|$)",i]${key.startsWith("diet:") ? `["amenity"~"^(${FOOD})$"]` : ""}`),
      // „Hafen Döner“ trägt die Sorte manchmal nur im Namen.
      ...(food ? [`["amenity"~"^(${FOOD})$"]["name"~"${pattern}",i]`] : []),
    ],
    known: true,
    named,
  };
}
