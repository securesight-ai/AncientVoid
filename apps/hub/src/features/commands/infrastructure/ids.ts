import { randomUUID } from "node:crypto";

/** Plan-Ids (UUID v4) für die Befehls-Routen. */
export const newPlanId = (): string => randomUUID();
