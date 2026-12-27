import { useState } from "preact/hooks";
import { Button, Modal } from "../../../shared/ui/index.ts";
import { useAccessFrame } from "../application/frame-context.ts";
import type { AccessProposalTarget } from "../application/ports.ts";
import { t, tAccess } from "../i18n.ts";

type Notice = Extract<AccessProposalTarget, { notice: string }>;
type Guide = { hint: string; example?: string };

/** ADR-0166: Nur Beispiele für den lokalen Editor. Nie Befehle aus dem Ereignis übernehmen. */
export function localGuide({ notice, access, present }: Notice): Guide | null {
  const name = /^[A-Z][A-Z0-9_]{0,63}$/.test(notice) ? notice : "DB_PASSWORD";
  if (notice === "PRIVATE_KEY" || access === "ssh" || notice.startsWith("SSH_")) {
    return {
      hint: tAccess(notice === "PRIVATE_KEY" ? "access.setup_key" : "access.setup_ssh"),
      example: '"ssh": { "server": { "host": "server.example.org", "user": "pflege", "key": "keys/server" } }',
    };
  }
  if (access === "sudo" || notice === "SUDO_PASSWORD") {
    return {
      hint: tAccess("access.setup_sudo"),
      example: '"sudo": { "dienst-stand": ["/usr/bin/systemctl", "status", "--no-pager", "beispiel.service"] }',
    };
  }
  if (access === "database" || /^(DB_|DATABASE_)/.test(notice)) {
    return {
      hint: tAccess("access.setup_db"),
      example: `"postgres": { "lager": { "port": 17392, "host": "db.example.org", "user": "leser", "database": "lager", "secret": "${name}", "tls": "verify" } }`,
    };
  }
  return present ? { hint: tAccess("access.setup_existing") } : null;
}

export function NoticeGuide({ guide, close }: { guide: Guide; close: () => void }) {
  const { copy } = useAccessFrame();
  const [copied, setCopied] = useState<boolean | null>(null);
  const title = tAccess("access.setup_title");
  const { example } = guide;
  return (
    <Modal open onClose={close} label={title} title={title} testid="access-proposal-dialog">
      <p class="ui-modal-text access-wrap">{guide.hint}</p>
      {example && <>
        <p class="dim">{tAccess("access.setup_example")}</p>
        <pre class="access-rule-example">{example}</pre>
      </>}
      <code class="access-path">{example ? "sudo av-zugang-edit rules" : "sudo av-zugang-edit secrets"}</code>
      <div class="ui-modal-actions">
        {example && <Button variant="primary" onClick={() => void copy.copyPath(example).then(setCopied, () => setCopied(false))}>
          {tAccess(copied === null ? "access.setup_copy" : copied ? "access.setup_copied" : "access.setup_failed")}
        </Button>}
        <Button class="ui-modal-cancel" onClick={close}>{t("common.close")}</Button>
      </div>
    </Modal>
  );
}
