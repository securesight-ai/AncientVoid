import { useEffect, useState } from "preact/hooks";
import { dauerSeit, type ChatStatusId } from "../domain/status.ts";
import { grundlage, schaetzung, type Zusammenfassung } from "../domain/schaetzung.ts";
import { tChat, tChatDynamic } from "../i18n.ts";

/**
 * Die Statuszeile — und die tatsächlich vergangene Zeit, wenn das Gespräch gerade
 * zusammengefasst wird.
 *
 * Eine Schätzung darf erst kommen, wenn der Hub eigene Läufe gemessen hat; bis dahin steht die
 * Zeit seit Beginn da, geglättet in Zehnerschritten. Kein Balken in Prozent: die Spanne der
 * gemessenen Läufe reicht von einer Minute bis zu einer Stunde, eine genaue Zahl wäre erfunden.
 */
export function ChatStatusText({ status, zusammenfassung }: { status: ChatStatusId; zusammenfassung: Zusammenfassung | null }) {
  const [jetzt, setJetzt] = useState(() => Date.now());
  useEffect(() => {
    if (zusammenfassung === null) return undefined;
    const T = setInterval(() => setJetzt(Date.now()), 10_000);
    return () => clearInterval(T);
  }, [zusammenfassung]);
  const dauer = status === "compacting" && zusammenfassung !== null ? dauerSeit(zusammenfassung.seit, jetzt) : null;
  const schatz =
    status === "compacting" && zusammenfassung !== null
      ? schaetzung(grundlage(zusammenfassung.grundlagen, zusammenfassung.adapter, zusammenfassung.model), Math.round((Date.now() - Date.parse(zusammenfassung.seit)) / 1000))
      : null;
  return (
    <>
      <span>{tChatDynamic(`chat.status_${status}`)}</span>
      {dauer !== null && <span class="chat-status-since">{tChat(dauer.key, { n: dauer.n })}</span>}
      {schatz !== null && (
        <span class="chat-status-estimate">{schatz.n === null ? tChat(schatz.key) : tChat(schatz.key, { n: schatz.n })}</span>
      )}
    </>
  );
}
