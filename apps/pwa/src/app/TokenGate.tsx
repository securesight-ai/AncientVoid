import { ProfilePicker } from "../features/session/presentation/ProfilePicker.tsx";
import { useSessionFrame } from "../features/session/application/frame-context.ts";
import { useEffect, useState } from "preact/hooks";
import { Button } from "../shared/ui/index.ts";
import { t } from "../shared/i18n/index.ts";
import { classifyGateError, gateMessage, lastHubContact } from "./token-gate.ts";
import { tApp } from "./i18n.ts";
import type { AdapterInfo } from "./api.ts";

export type TokenGateDeps = {
  getToken: () => string;
  setToken: (token: string) => void;
  /** Der geschützte Aufruf, den main.tsx reicht (`adapters()`): ein falsches Token scheitert
   * hier — das Ergebnis selbst liest das Tor nicht. */
  verifyToken: () => Promise<AdapterInfo[]>;
};

export function TokenGate({
  onReady,
  rejected,
  deps,
}: {
  onReady: () => void;
  rejected: string;
  deps: TokenGateDeps;
}) {
  const [token, setVal] = useState(deps.getToken());
  const { profile } = useSessionFrame().device;
  const [firstLogin] = useState(!token && !profile.read());
  const [error, setError] = useState("");
  // BUG-0054: the automatic check fails after the first paint. Without this,
  // a stored token that the hub rejects leaves a filled field and "Verbinden"
  // and no reason.
  useEffect(() => {
    if (rejected) setError(rejected);
  }, [rejected]);
  const [checking, setChecking] = useState(false);
  // Real find: a hidden, case-sensitive, hyphen-containing token typed on a
  // phone keyboard is exactly the kind of input mobile autocorrect/
  // autocapitalize silently mangles, and type="password" means the user
  // can never see what actually landed in the field to catch it.
  const [reveal, setReveal] = useState(false);
  const submit = async () => {
    // EPIC-P57 T57.9: ein leeres Token braucht keinen Hub-Aufruf — gleich sagen, woher es kommt.
    if (token.trim() === "") {
      setError(gateMessage("empty", ""));
      return;
    }
    setChecking(true);
    setError("");
    try {
      deps.setToken(token.trim());
      // BUG-0006 (part 2): health() needs no token, so this used to
      // "verify" an empty or wrong token as valid — the actual API calls
      // would then 401 on the very next screen. adapters() is protected.
      await deps.verifyToken();
      if (firstLogin && !profile.read()) profile.save("chat");
      onReady();
    } catch (err) {
      setError(gateMessage(classifyGateError(err), err instanceof Error ? err.message : "connection failed", lastHubContact()));
    } finally {
      setChecking(false);
    }
  };
  return (
    <div class="card form-grid pairing">
      <div class="pairing-sky" aria-hidden="true">
        <div class="pairing-cube">
          <span /><span /><span /><span /><span /><span />
        </div>
      </div>
      <div class="pairing-heading">
        <h2>{tApp("app.sign_in")}</h2>
        <bdi>{window.location.host}</bdi>
        <p class="dim">{tApp("app.token_scope")}</p>
      </div>
      <label>
        {t("common.device_token")}
        <div style="display: flex; gap: 8px">
          <input
            // Preact 11 typisiert <input> je type-Variante; ein Literal-Union passt zu keiner.
            {...(reveal ? { type: "text" as const } : { type: "password" as const })}
            value={token}
            onInput={(e) => setVal((e.target as HTMLInputElement).value)}
            placeholder={tApp("app.token_placeholder")}
            autocapitalize="off"
            autocorrect="off"
            autocomplete="off"
            spellcheck={false}
            style="flex: 1"
          />
          <Button
            onClick={() => setReveal((v) => !v)}
            aria-label={reveal ? t("common.hide_token") : t("common.show_token")}
            title={reveal ? t("common.hide_token") : t("common.show_token")}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
              <path d="M2 12Q12 -3 22 12Q12 27 2 12Z" />
              <circle cx="12" cy="12" r="3" />
              {reveal && <path d="M3 3L21 21" />}
            </svg>
          </Button>
        </div>
      </label>
      <details class="pairing-help">
        <summary>{tApp("app.token_intro_1")}</summary>
        <p>{tApp("app.token_intro_2")}</p>
        <code>{tApp("app.token_issue")}</code>
      </details>
      <ProfilePicker initial={firstLogin ? "chat" : "full"} />
      {error && (
        <div role="alert" style="color: var(--err)">
          {error}
        </div>
      )}
      <Button  aria-busy={checking} onClick={submit} disabled={checking} variant="primary" class={checking ? "busy" : undefined}>
        {checking ? t("common.loading_dots") : t("common.connect")}
      </Button>
    </div>
  );
}
