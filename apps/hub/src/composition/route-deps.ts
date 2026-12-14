/**
 * Die `deps` einer Routen-Registrierung so, wie das Feature sie deklariert (EPIC-P112 T112.116).
 * Die Composition reicht an der Stelle nur diesen Ausschnitt durch. Den ganzen `HubAppDeps`-Sack
 * zu reichen würde typesubtypisch durchgehen und das Feature still mit jedem neuen Hub-Feld
 * wachsen lassen; ein Objektliteral mit diesem Typ lässt zusätzliche Felder nicht zu.
 */
export type RouteDepsVon<R> = R extends (app: never, ctx: infer Ctx) => unknown
  ? Ctx extends { deps: infer Deps }
    ? Deps
    : never
  : never;
