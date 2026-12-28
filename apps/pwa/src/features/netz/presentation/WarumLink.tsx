import { tNetz } from "../i18n.ts";

/** Der „Warum“-Link: öffnet die Notiz im Vault, die sagt, warum es den Host oder Ort gibt. Ohne Pfad kein Link. */
export function WarumLink({ pfad, href }: { pfad: string | null; href: (pfad: string) => string }) {
  if (pfad === null) return null;
  return (
    <a class="netz-warum" href={href(pfad)} data-testid="netz-warum">
      {tNetz("netz.warum")}
    </a>
  );
}
