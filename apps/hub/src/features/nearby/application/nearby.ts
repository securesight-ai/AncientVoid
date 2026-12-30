import type { NearbyPlace, NearbyRequest, NearbyResponse, SharedPosition } from "@ancientvoid/contracts";
import { wantedOf } from "../domain/categories.ts";
import { coarse, measuredWalk, straightMeters, type Point } from "../domain/geo.ts";
import { localTime, openState } from "../domain/opening-hours.ts";
import { firstAnswer, type FirstAnswerOptions } from "./first-answer.ts";
import { foundText, hintText, noPositionText, nothingText, unavailableText } from "./nearby-text.ts";
import type { FoundPlace, NearbyDeps } from "./ports.ts";
import { Positions } from "./positions.ts";

/** Erst eng, dann weiter: In der Stadt reicht ein Kilometer, auf dem Land nicht. */
const RADII = [1000, 3000, 10_000] as const;
/** Ein bestimmter Laden darf weiter weg sein. */
const NAME_RADII = [4000, 15_000] as const;
/** So viele Orte sollten zur Wahl stehen, bevor nicht weiter gesucht wird. */
const ENOUGH = 8;
/** Mehr Ziele nimmt der Wegedienst nicht gern auf einmal, und mehr liest niemand. */
const MAX_PLACES = 24;
/** Derselbe Laden steht manchmal doppelt in der Karte, als Punkt und als Gebäude. */
const SAME_PLACE_M = 60;
/** Die Gegend steht in jeder Frage und darf sie nicht aufhalten. */
const AREA_MS = 1500;

export class Nearby {
  private readonly deps: NearbyDeps;
  private readonly positions: Positions;
  private readonly areas = new Map<string, string>();

  constructor(deps: NearbyDeps) {
    this.deps = deps;
    this.positions = new Positions(deps.now);
  }

  share(sessionId: string, position: SharedPosition | null): void {
    this.positions.share(sessionId, position);
  }

  /** Was der Agent zu dieser Frage über den Standort erfährt: die Gegend und den Befehl, nie die Koordinaten. */
  async hint(sessionId: string, command: string): Promise<string> {
    const position = this.positions.of(sessionId);
    return hintText(position ? { area: await this.areaOf(position), accuracyM: position.accuracyM } : null, `${command} umkreis ${sessionId}`);
  }

  async search(sessionId: string, request: NearbyRequest, command: string): Promise<NearbyResponse> {
    const position = this.positions.of(sessionId);
    if (!position) return { status: "no_position", places: [], text: noPositionText() };
    const wanted = request.what.flatMap((text) => { const one = wantedOf(text); return one ? [{ ...one, text }] : []; });
    const what = request.what.join(", ");
    if (wanted.length === 0) return { status: "ready", places: [], text: nothingText(what, null) };
    const filters = [...new Set(wanted.flatMap((one) => one.filters))];
    const radii = request.radiusM ? [request.radiusM] : wanted.some((one) => one.known) ? RADII : NAME_RADII;
    let found: FoundPlace[] = [];
    let radiusM: number = radii[0]!;
    for (radiusM of radii) {
      const query = { center: coarse(position), radiusM, what: request.what, filters };
      const answer = await firstAnswer(this.deps.places, (source, signal) => source.find(query, signal), this.tries("Orte", 3000, 9000));
      if (answer === null) return { status: "unavailable", places: [], text: unavailableText() };
      found = distinct(position, answer);
      if (found.length >= (wanted.some((one) => one.known) ? ENOUGH : wanted.length)) break;
    }
    // Was die Karte nicht unter diesem Namen führt, ist vielleicht eine Adresse.
    const missing = wanted.filter((one) => !one.known && !found.some((place) => one.named(place.name)));
    if (missing.length > 0) found = distinct(position, [...found, ...(await this.byAddress(position, missing.map((one) => one.text), Math.max(...radii)))]);
    if (found.length === 0) return { status: "ready", places: [], text: nothingText(what, radiusM) };
    const places = await this.withWalks(position, found.slice(0, MAX_PLACES));
    const text = foundText({ area: await this.areaOf(position), accuracyM: position.accuracyM, ageMs: this.positions.ageMs(sessionId), what, radiusM, places, more: found.length - places.length, command: `${command} umkreis ${sessionId}` });
    return { status: "ready", places, text };
  }

  private async byAddress(position: SharedPosition, texts: readonly string[], radiusM: number): Promise<FoundPlace[]> {
    const near = coarse(position);
    const located = await Promise.all(texts.map((text) => firstAnswer(this.deps.addresses, (source, signal) => source.locate(text, near, signal), this.tries("Adresse", 2000, 4000))));
    return located.filter((place): place is FoundPlace => place !== null && straightMeters(position, place) <= radiusM);
  }

  private async withWalks(position: SharedPosition, found: readonly FoundPlace[]): Promise<NearbyPlace[]> {
    const walks = await firstAnswer(this.deps.walks, (source, signal) => source.walks(position, found, signal), this.tries("Fußwege", 2500, 6000));
    const now = localTime(this.deps.now(), position.at);
    return found.map((place, i): NearbyPlace => {
      const walk = measuredWalk(position, place, walks?.[i]?.meters, walks?.[i]?.seconds);
      return {
        name: place.name,
        address: place.address,
        ...walk,
        ...openState(place.openingHours, now),
        directions: directionsTo(place),
        website: place.website,
      };
    }).sort((a, b) => a.meters - b.meters);
  }

  private async areaOf(position: Point): Promise<string | null> {
    const at = coarse(position);
    const key = `${at.lat},${at.lon}`;
    const known = this.areas.get(key);
    if (known !== undefined) return known;
    const area = await firstAnswer(this.deps.areas, (source, signal) => source.area(at, signal), this.tries("Gegend", 600, AREA_MS));
    if (area === null) return null;
    if (this.areas.size >= 200) this.areas.delete(this.areas.keys().next().value!);
    this.areas.set(key, area);
    return area;
  }

  private tries(what: string, patienceMs: number, timeoutMs: number): FirstAnswerOptions {
    return { patienceMs, timeoutMs, failed: (source, error) => this.deps.warn("nearby source failed", { what, source, err: error instanceof Error ? error.message : String(error) }) };
  }
}

/** Mit Namen und Ort zeigt die Karten-App den Laden selbst; ohne Ort wäre die Straße nicht eindeutig, dann zählt der Punkt. */
function directionsTo({ name, address, lat, lon }: FoundPlace): string {
  const target = !address?.includes(", ") ? `${lat},${lon}` : address.startsWith(name) ? address : `${name}, ${address}`;
  // Klammern beenden in Markdown den Verweis, encodeURIComponent lässt sie stehen.
  const safe = encodeURIComponent(target).replace(/[!'()*]/g, (one) => `%${one.charCodeAt(0).toString(16).toUpperCase()}`);
  return `https://www.google.com/maps/dir/?api=1&travelmode=walking&destination=${safe}`;
}

/** Nächste zuerst, jeder Laden einmal. */
function distinct(from: Point, places: readonly FoundPlace[]): FoundPlace[] {
  const kept: FoundPlace[] = [];
  for (const place of [...places].sort((a, b) => straightMeters(from, a) - straightMeters(from, b))) {
    const twin = kept.findIndex((one) => one.name.toLowerCase() === place.name.toLowerCase() && straightMeters(one, place) < SAME_PLACE_M);
    if (twin < 0) kept.push(place);
    else if (!kept[twin]!.openingHours && place.openingHours) kept[twin] = place;
  }
  return kept;
}
