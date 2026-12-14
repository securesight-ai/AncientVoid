import { t } from "../../../shared/i18n/index.ts";
import type { LoopOnboarding } from "@ancientvoid/contracts";
import type { OnboardDraft } from "../domain/loop-form.ts";

/** ADR-0045: das Formular „Neues Repo anbinden“ — das Geheimnis bleibt im Speicher des Aufrufers. */
export function OnboardFields({ onboarding, onboard, onOnboard }: { onboarding: LoopOnboarding; onboard: OnboardDraft; onOnboard: (next: OnboardDraft) => void }) {
  return (
            <fieldset class="loop-onboard">
              <legend>{onboarding.label}</legend>
              {onboarding.fields.map((f) => (
                <label key={f.key}>
                  {f.label}
                  {f.required ? " *" : ""}
                  {f.kind === "select" ? (
                    <select aria-label={f.label} value={onboard.values[f.key] ?? f.choices?.[0]?.value ?? ""} onChange={(e) => onOnboard({ ...onboard, values: { ...onboard.values, [f.key]: (e.target as HTMLSelectElement).value } })}>
                      {f.choices?.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input type="text" aria-label={f.label} placeholder={f.placeholder ?? ""} value={onboard.values[f.key] ?? ""} onInput={(e) => onOnboard({ ...onboard, values: { ...onboard.values, [f.key]: (e.target as HTMLInputElement).value } })} autocapitalize="off" autocorrect="off" spellcheck={false} />
                  )}
                </label>
              ))}
              {onboarding.secret && (
                <>
                  <label>
                    {onboarding.secret.label} *
                    <input type="password" aria-label={onboarding.secret.label} autocomplete="off" value={onboard.secret} onInput={(e) => onOnboard({ ...onboard, secret: (e.target as HTMLInputElement).value })} />
                  </label>
                  {onboarding.secret.hint && <div class="dim">{onboarding.secret.hint}</div>}
                </>
              )}
              {onboarding.notes?.map((n) => <div class="dim">{n}</div>)}
              <div class="dim">{t("loops.setup_on_start")} {onboarding.secret ? "Das Token wird nicht gespeichert." : ""}</div>
            </fieldset>
  );
}
