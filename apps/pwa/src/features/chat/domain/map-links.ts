const BARE_ROUTE = /(?<!\]\()https:\/\/www\.google\.com\/maps\/dir\/\?[^\s<>()]+/g;

/** Eine nackte Wegadresse ist auf dem Handy drei Zeilen Buchstabensalat; als Verweis mit Worten ist sie ein Tipp (ADR-0193). */
export function routesAsLinks(text: string, label: string): string {
  return text.replace(BARE_ROUTE, (url) => `[${label}](${url})`);
}
