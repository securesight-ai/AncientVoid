import { t } from "../../../shared/i18n/index.ts";
import { useState } from "preact/hooks";
import type { NewSessionClient, PiProviderBody } from "../application/ports.ts";
import { useCustomModels } from "../application/use-custom-models.ts";
import { Sheet, Button } from "../../../shared/ui/index.ts";
import { tNewSession } from "../i18n.ts";

type Api = Pick<NewSessionClient, "customModels" | "addCustomModel" | "removeCustomModel" | "addPiProvider">;

/**
 * ADR-0060: eigene Modelle und Endpunkte, direkt am Modell-Dropdown. „Modell“ trägt eine Id ins
 * Hub-Register ein (der Harness bekommt sie unverändert als --model); „Endpunkt“ (nur pi) schreibt
 * einen Provider in pi's models.json — der Schlüssel steht als $UMGEBUNGSVARIABLE, nie im Klartext
 * im Hub.
 */
export function CustomModelDialog({ adapter, canEndpoint, hub, onClose, onChanged }: { adapter: string; canEndpoint: boolean; hub: Api; onClose: () => void; onChanged: (pick?: string) => void }) {
  const [tab, setTab] = useState<"model" | "endpoint">("model");
  const { items, busy, error, note, saveModel: store, saveEndpoint: storeEndpoint, remove } = useCustomModels(hub, adapter, onChanged);
  // Modell
  const [id, setId] = useState("");
  const [label, setLabel] = useState("");
  const [everywhere, setEverywhere] = useState(false);
  // Endpunkt
  const [name, setName] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [apiKind, setApiKind] = useState<PiProviderBody["api"]>("openai-completions");
  const [apiKey, setApiKey] = useState("");
  const [modelId, setModelId] = useState("");
  const [context, setContext] = useState("");
  const [reasoning, setReasoning] = useState(false);
  const [replace, setReplace] = useState(false);

  const saveModel = () => void store({ id, label, everywhere }, () => {
    setId("");
    setLabel("");
  });
  const saveEndpoint = () => void storeEndpoint({ name, baseUrl, apiKind, apiKey, modelId, context, reasoning, replace });

  const field = "display: grid; gap: 4px; font-size: calc(13px * var(--font-scale, 1))";
  const exists = /schon/.test(error ?? "");

  return (
    <Sheet open onClose={onClose} label={tNewSession("newsession.own_model_endpoint")} variant="modal" testid="modal" class="custom-model-dialog">
        <h3>{tNewSession("newsession.own_model_endpoint")}</h3>
        {canEndpoint && (
          <div class="row" role="tablist">
            <Button role="tab" aria-selected={tab === "model"} onClick={() => setTab("model")} variant="primary" class={tab === "model" ? undefined : undefined}>
              {t("common.model")}
            </Button>
            <Button role="tab" aria-selected={tab === "endpoint"} onClick={() => setTab("endpoint")} variant="primary" class={tab === "endpoint" ? undefined : undefined}>
              {tNewSession("newsession.endpoint_pi")}
            </Button>
          </div>
        )}
        {tab === "model" || !canEndpoint ? (
          <>
            <label style={field}>
              {tNewSession("newsession.model_id")}
              <input value={id} onInput={(e) => setId((e.target as HTMLInputElement).value)} placeholder={tNewSession("new-session.anthropic_model")} autocapitalize="off" autocorrect="off" spellcheck={false} />
            </label>
            <label style={field}>
              {tNewSession("newsession.display_name_optional")}
              <input value={label} onInput={(e) => setLabel((e.target as HTMLInputElement).value)} placeholder={tNewSession("new-session.opus")} />
            </label>
            <label class="row" style="gap: 8px; font-size: calc(13px * var(--font-scale, 1))">
              <input type="checkbox" checked={everywhere} onChange={(e) => setEverywhere((e.target as HTMLInputElement).checked)} />
              {tNewSession("newsession.offer_in_all_harnesses")} {adapter})
            </label>
            <div class="dim" style="font-size: calc(12px * var(--font-scale, 1))">
              {tNewSession("newsession.hub_passes_id")}
            </div>
            <div class="modal-actions">
              <Button disabled={busy || !id.trim()} onClick={saveModel} variant="primary">
                {busy ? t("common.loading_dots") : t("common.save")}
              </Button>
            </div>
          </>
        ) : (
          <>
            <label style={field}>
              {tNewSession("newsession.provider_name")}
              <input value={name} onInput={(e) => setName((e.target as HTMLInputElement).value)} placeholder={tNewSession("new-session.gpubox")} autocapitalize="off" spellcheck={false} />
            </label>
            <label style={field}>
              {tNewSession("newsession.base_url")}
              <input value={baseUrl} onInput={(e) => setBaseUrl((e.target as HTMLInputElement).value)} placeholder={tNewSession("new-session.endpoint_url")} inputMode="url" autocapitalize="off" spellcheck={false} />
            </label>
            <label style={field}>
              {tNewSession("newsession.interface")}
              <select value={apiKind} onChange={(e) => setApiKind((e.target as HTMLSelectElement).value as PiProviderBody["api"])}>
                <option value="openai-completions">{tNewSession("newsession.openai_compatible")}</option>
                <option value="anthropic-messages">{tNewSession("newsession.anthropic_compatible")}</option>
                <option value="google-generative-ai">{tNewSession("newsession.google_compatible")}</option>
              </select>
            </label>
            <label style={field}>
              {tNewSession("newsession.api_key_env")}
              <input value={apiKey} onInput={(e) => setApiKey((e.target as HTMLInputElement).value)} placeholder={tNewSession("new-session.gpubox_key")} autocapitalize="off" spellcheck={false} />
            </label>
            <label style={field}>
              {tNewSession("newsession.model_id_at_endpoint")}
              <input value={modelId} onInput={(e) => setModelId((e.target as HTMLInputElement).value)} placeholder={tNewSession("new-session.halogen_model")} autocapitalize="off" spellcheck={false} />
            </label>
            <label style={field}>
              {tNewSession("newsession.context_window_tokens")}
              <input value={context} onInput={(e) => setContext((e.target as HTMLInputElement).value)} inputMode="numeric" placeholder="131072" />
            </label>
            <label class="row" style="gap: 8px; font-size: calc(13px * var(--font-scale, 1))">
              <input type="checkbox" checked={reasoning} onChange={(e) => setReasoning((e.target as HTMLInputElement).checked)} />
              {tNewSession("newsession.model_thinks")}
            </label>
            {exists && (
              <label class="row" style="gap: 8px; font-size: calc(13px * var(--font-scale, 1))">
                <input type="checkbox" checked={replace} onChange={(e) => setReplace((e.target as HTMLInputElement).checked)} />
                {tNewSession("newsession.replace_existing_provider")}
              </label>
            )}
            <div class="dim" style="font-size: calc(12px * var(--font-scale, 1))">
              {tNewSession("newsession.writes_pi_models_json")}
            </div>
            <div class="modal-actions">
              <Button disabled={busy || !name.trim() || !baseUrl.trim() || !modelId.trim()} onClick={() => void saveEndpoint()} variant="primary">
                {busy ? t("common.loading_dots") : tNewSession("newsession.add_entry")}
              </Button>
            </div>
          </>
        )}
        {error && <div class="composer-notice err">{error}</div>}
        {note && <div class="composer-notice">{note}</div>}
        {items.length > 0 && (
          <div class="custom-model-list">
            <strong style="font-size: calc(13px * var(--font-scale, 1))">{tNewSession("newsession.own_models")}</strong>
            {items.map((m) => (
              <div key={m.id} class="row" style="justify-content: space-between; gap: 8px">
                <span class="mono" style="overflow-wrap: anywhere; font-size: calc(12px * var(--font-scale, 1))">
                  {m.label ? `${m.label} · ` : ""}
                  {m.id}
                  <span class="dim"> {m.adapters.length === 0 ? tNewSession("newsession.all_paren") : `(${m.adapters.join(", ")})`}</span>
                </span>
                <Button aria-label={tNewSession("newsession.remove_entry", { "id": m.id })} disabled={busy} onClick={() => void remove(m.id)}>
                  ✕
                </Button>
              </div>
            ))}
          </div>
        )}
        <div class="modal-actions">
          <Button onClick={onClose}>
            {t("common.close")}
          </Button>
        </div>
    </Sheet>
  );
}
