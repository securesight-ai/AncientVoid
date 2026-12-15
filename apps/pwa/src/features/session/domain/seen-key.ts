/** Schlüssel des Lesezeigers je Rechner und Sitzung (rein). */
export const seenKey = (hostKey: string, sessionId: string): string => `${hostKey}:${sessionId}`;
