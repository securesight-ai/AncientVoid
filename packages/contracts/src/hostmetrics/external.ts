import { z } from "zod";

/**
 * ADR-0186: das Format, in dem ein fremdes Messprogramm auf stdout berichtet. Der Hub kennt nur
 * dieses JSON, nie das Programm dahinter. Bewusst ohne `powerDomain`: ein externer Wert zählt in
 * keiner Summe.
 */
export const EXTERNAL_READINGS_FORMAT = "ancientvoid.messwerte/1";

export const ExternalReadings = z.object({
  format: z.literal(EXTERNAL_READINGS_FORMAT),
  points: z
    .array(
      z.object({
        key: z.string().min(1).max(120),
        device: z.string().max(120),
        label: z.string().max(120),
        unit: z.string().max(20),
        /** null = nicht gemessen, dann mit `reason` (ADR-0023). */
        value: z.number().nullable(),
        reason: z.string().max(200).optional(),
      }),
    )
    .max(200),
});
export type ExternalReadings = z.infer<typeof ExternalReadings>;
