import { useEffect, useState } from "preact/hooks";
import { dauerSeit, type ChatStatusId } from "../domain/status.ts";
import { tChat, tChatDynamic } from "../i18n.ts";

/**
 * Die Statuszeile — und die tatsächlich vergangene Zeit, wenn das Gespräch gerade
 * zusammengefasst wird.
 *
 * Eine Schätzung darf erst kommen, wenn der Hub eigene Läufe gemessen hat; bis dahin steht die
 * Zeit seit Beginn da, geglättet in Zehnerschritten. Kein Balken in Prozent: die Spanne der
 * gemessenen Läufe reicht von einer Minute bis zu einer Stunde, eine genaue Zahl wäre erfunden.
 */
export function ChatStatusText({ status, seit }: { status: ChatStatusId; seit: string | null }) {
  const [jetzt, setJetzt] = useState(() => Date.now());
  useEffect(() => {
    if (seit === null) return undefined;
    const T = setInterval(() => setJetzt(Date.now()), 10_000);
    return () => clearInterval(T);
  }, [seit]);
  const dauer = status === "compacting" && seit !== null ? dauerSeit(seit, jetzt) : null;
  return (
    <>
      <span>{tChatDynamic(`chat.status_${status}`)}</span>
      {dauer !== null && <span class="chat-status-since">{tChat(dauer.key, { n: dauer.n })}</span>}
    </>
  );
}
