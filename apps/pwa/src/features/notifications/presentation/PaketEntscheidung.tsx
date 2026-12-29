import { paketRepo, paketTitel } from "@ancientvoid/contracts";
import { Button } from "../../../shared/ui/index.ts";
import { usePaketEntscheidung } from "../application/use-paket-entscheidung.ts";
import { tNotifications } from "../i18n.ts";

export function PaketEntscheidung() {
  const { stand, fehler, busy, entscheiden } = usePaketEntscheidung();
  return <div class="notif-analysis">
    {fehler && <p role="alert">{tNotifications("notifications.p_error")}</p>}
    {stand?.erklaerung && <p>{stand.erklaerung}</p>}
    {stand?.issues.map(issue => <div class="package-finding" key={issue.id}>
      <strong>{paketTitel(issue)}</strong>
      {issue.entscheidung === undefined ? <>
        <p>{tNotifications("notifications.publish", { repo: paketRepo })}</p>
        <Button disabled={busy} onClick={() => void entscheiden(issue, true)}>{tNotifications("notifications.p_yes")}</Button>
        <Button disabled={busy} onClick={() => void entscheiden(issue, false)}>{tNotifications("notifications.p_no")}</Button>
      </> : typeof issue.entscheidung === "number" ?
        <a href={`https://github.com/${paketRepo}/issues/${issue.entscheidung}`} target="_blank" rel="noreferrer"> #{issue.entscheidung}</a> :
        <p>{issue.entscheidung === "nein" ? tNotifications("notifications.p_skip") : tNotifications("notifications.p_unknown")}</p>}
    </div>)}
  </div>;
}
