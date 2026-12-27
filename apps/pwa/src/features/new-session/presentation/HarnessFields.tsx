import { modelRole } from "../domain/model-role.ts";
import { useEffect, useState } from "preact/hooks";
import { t } from "../../../shared/i18n/index.ts";
import { Button } from "../../../shared/ui/index.ts";
import type { NewSessionAdapter, NewSessionClient } from "../application/ports.ts";
import { CustomModelDialog } from "./CustomModelDialog.tsx";
import type { useModelCatalog } from "../application/use-model-catalog.ts";
import { tNewSession } from "../i18n.ts";
import { defaultEffortOf, effortsFor } from "@ancientvoid/contracts";

interface Props {
  hub: NewSessionClient;
  loop: { id: string } | null;
  adapters: NewSessionAdapter[];
  adapter: string;
  onPickModel: (id: string) => void;
  pickAdapter: (id: string) => void;
  replacedDriver: string | null;
  mode: string;
  setMode: (mode: string) => void;
  effort: string;
  setEffort: (effort: string) => void;
  catalog: ReturnType<typeof useModelCatalog>;
}

/** Adapter, Modus und Modell — bei Loops nur für den Factory-Treiber. */
export function HarnessFields({ hub, loop, adapters, adapter, onPickModel, pickAdapter, replacedDriver, mode, setMode, effort, setEffort, catalog: state }: Props) {
  const { model, setModel, catalog, defaultModel, customIds, catalogError, refreshCatalog, modelChoice } = state;
  const [customOpen, setCustomOpen] = useState(false);
  const features = adapters.find((a) => a.id === adapter)?.capabilities.features;
  const modes = features?.permissionModes ?? [];
  const choices = !loop && modelChoice ? (catalog ?? []).flatMap(({ id }) => {
    const role = modelRole(id);
    return role ? [{ id, role }] : [];
  }) : [];
  const pick = (id: string) => { setModel(id); onPickModel(id); };
  const efforts = !loop && features?.effortChoice === true && modelChoice ? effortsFor(catalog ?? [], model || defaultModel) : [];
  // Wechselt das Modell auf eines, das die gewählte Stufe nicht kennt, fällt die Wahl auf den Standard zurück.
  useEffect(() => {
    if (effort && !efforts.includes(effort)) setEffort("");
  }, [effort, efforts.join(",")]);
  return (
    <>
      <label>
        {loop ? tNewSession("newsession.factory_driver") : tNewSession("newsession.adapter")}
        <select value={adapter} onChange={(e) => { pickAdapter((e.target as HTMLSelectElement).value); }}>
          {adapters.filter((a) => !loop || ["claude", "maki"].includes(a.id)).map((a) => (
            <option key={a.id} value={a.id}>
              {a.id}
              {a.capabilities.features && !a.capabilities.features.followUp ? tNewSession("newsession.observe_only_suffix") : ""}
            </option>
          ))}
        </select>
      </label>
      {loop?.id === "securesight-factory" && replacedDriver && (
        <div class="tool-gate warn" role="status">
          {tNewSession("newsession.factory_driver_only")}{replacedDriver}{tNewSession("newsession.was_replaced")}
        </div>
      )}
      {features?.toolGate === "bypass" && (
        <div class="tool-gate warn">{adapter}{tNewSession("newsession.tools_run_unasked")}</div>
      )}
      {!loop && modes.length > 0 && (
        <label>
          {t("common.mode")}
          <select aria-label={t("common.mode")} value={mode} onChange={(e) => setMode((e.target as HTMLSelectElement).value)}>
            <option value="">{t("common.hub_default")}</option>
            {modes.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </label>
      )}
      {modelChoice && (
        <label>
          {loop ? tNewSession("newsession.driver_model") : t("common.model")}
          {catalog && catalog.length > 0 ? (
            <select value={model} onChange={(e) => pick(e.currentTarget.value)}>
              <option value="">{t("session.harness_default")}</option>
              {catalog.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label ?? m.id}
                  {m.id === defaultModel ? t("newsession.default_suffix") : ""}
                  {customIds.includes(m.id) ? t("newsession.own_suffix") : ""}
                </option>
              ))}
            </select>
          ) : (
            <input
              value={model}
              onInput={(e) => setModel((e.target as HTMLInputElement).value)}
              placeholder={t("session.harness_default")}
              autocapitalize="off"
              autocorrect="off"
              spellcheck={false}
            />
          )}
        </label>
      )}
      {choices.length > 0 && (
        <details>
          <summary>{tNewSession("newsession.choose_task")}</summary>
          {choices.map(({ id, role }) => (
            <Button key={id} type="button" aria-pressed={model === id} onClick={() => pick(id)}>
              {tNewSession(`newsession.${role}_task`)} · {id}
            </Button>
          ))}
        </details>
      )}
      {efforts.length > 0 && (
        <label>
          {t("common.effort")}
          <select aria-label={t("common.effort")} title={t("common.effort_hint")} value={effort} onChange={(e) => setEffort((e.target as HTMLSelectElement).value)}>
            <option value="">{defaultEffortOf(catalog ?? [], model || defaultModel) ? `${t("common.standard")} (${defaultEffortOf(catalog ?? [], model || defaultModel)})` : t("common.standard")}</option>
            {efforts.map((e) => (
              <option key={e} value={e}>
                {e}
              </option>
            ))}
          </select>
        </label>
      )}
      {modelChoice && catalogError && (
        <div class="tool-gate warn" role="status">{tNewSession("newsession.catalog_failed", { reason: catalogError })}</div>
      )}
      {modelChoice && (
        <Button onClick={() => setCustomOpen(true)} style="justify-self: start">
          {tNewSession("newsession.add_own_model_endpoint")}
        </Button>
      )}
      {customOpen && (
        <CustomModelDialog
          adapter={adapter}
          canEndpoint={adapter === "pi"}
          hub={hub}
          onClose={() => setCustomOpen(false)}
          onChanged={refreshCatalog}
        />
      )}
    </>
  );
}
