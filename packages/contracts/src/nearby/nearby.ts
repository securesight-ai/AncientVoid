import { z } from "zod";

/**
 * Orte in der Nähe (ADR-0193): Der Mensch gibt am Gerät seinen Standort frei, der Hub sucht damit Orte und echte Fußwege.
 * Der Standort reist als eigenes Feld neben der Frage und nie in ihrem Text; so steht er weder im Verlauf noch im Journal.
 */
export const SharedPosition = z.object({
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  /** Radius in Metern, in dem das Gerät mit 95 % Sicherheit steht. */
  accuracyM: z.number().nonnegative().max(1_000_000),
  /** Zeitpunkt der Messung, mit dem Zeitversatz des Geräts: Daraus folgt auch, was dort gerade geöffnet hat. */
  at: z.iso.datetime({ offset: true }),
});
export type SharedPosition = z.infer<typeof SharedPosition>;

export const NearbyRequest = z.object({
  /** „Döner“, „Apotheke“ oder Namen bestimmter Orte. */
  what: z.array(z.string().trim().min(2).max(80)).min(1).max(8),
  radiusM: z.number().int().min(100).max(25_000).optional(),
});
export type NearbyRequest = z.infer<typeof NearbyRequest>;

export const NearbyPlace = z.object({
  name: z.string(),
  address: z.string().nullable(),
  meters: z.number().int().nonnegative(),
  minutes: z.number().int().nonnegative(),
  /** true = kein Wegedienst hat geantwortet, die Angabe ist aus der Luftlinie geschätzt. */
  estimated: z.boolean(),
  open: z.enum(["open", "closed", "unknown"]),
  /** „bis 22:00“ oder „öffnet 11:30“; sonst die Öffnungszeiten, wie sie in den Kartendaten stehen. */
  hours: z.string().nullable(),
  /** Öffnet auf dem Handy die Karten-App mit dem Fußweg dorthin. */
  directions: z.string(),
  website: z.string().nullable(),
});
export type NearbyPlace = z.infer<typeof NearbyPlace>;

export const NearbyResponse = z.object({
  /** `no_position`: Diese Session hat keinen (oder nur einen veralteten) Standort. `unavailable`: Kein Kartendienst antwortet. */
  status: z.enum(["ready", "no_position", "unavailable"]),
  places: z.array(NearbyPlace),
  /** Dasselbe als Text für den Agenten, samt dem, was er daraus machen soll. */
  text: z.string(),
});
export type NearbyResponse = z.infer<typeof NearbyResponse>;
