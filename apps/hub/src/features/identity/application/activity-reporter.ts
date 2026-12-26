import { REPORTER_TOKEN_PREFIX } from "@ancientvoid/contracts";
import type { TokenServiceApi } from "./api.ts";

/**
 * ADR-0164 (EPIC-P123 T123.8): der Zugang einer Session, nur für Meldungen ihrer eigenen Arbeit. Der Hub
 * stellt ihn beim Start des Arbeitsprozesses aus und reicht ihn der Arbeitsumgebung. Der Klartext lebt nur
 * in diesem Prozess — gespeichert ist der Hash; nach einem Neustart bekommt der nächste Start einen neuen.
 *
 * Ein Zugang gilt über Züge hinweg: ein im Hintergrund gemeldeter Lauf überlebt den Zug, in dem er begann,
 * und meldet mit demselben Zugang weiter. Archivieren und Löschen der Session widerrufen ihn.
 */
export function createActivityReporter(tokens: Pick<TokenServiceApi, "issue" | "verify">): (sessionId: string) => string {
  const klartext = new Map<string, string>();
  return (sessionId) => {
    const bekannt = klartext.get(sessionId);
    if (bekannt !== undefined && tokens.verify(bekannt)) return bekannt;
    const { token } = tokens.issue(`${REPORTER_TOKEN_PREFIX}${sessionId}`);
    klartext.set(sessionId, token);
    return token;
  };
}
