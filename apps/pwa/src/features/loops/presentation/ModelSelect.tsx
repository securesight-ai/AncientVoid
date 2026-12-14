import { t } from "../../../shared/i18n/index.ts";
import { useEffect, useRef, useState } from "preact/hooks";
import type { ModelOption } from "@ancientvoid/contracts";
import type { LoopCatalog } from "../application/ports.ts";

/**
 * ADR-0140: ein Modell aus dem Katalog des gewählten Adapters — dieselbe Quelle wie das
 * Modell-Feld einer Session. Der Katalog-Default ist vorbefüllt: Er ist, was der Harness ohne
 * Wahl fährt. Ohne Katalog freier Text; lädt der Katalog nicht, bleibt es beim Feld.
 */
export function ModelSelect({ api, adapterId, label, value, onChange }: { api: LoopCatalog; adapterId: string; label: string; value: string; onChange: (next: string) => void }) {
  const [catalog, setCatalog] = useState<{ adapterId: string; models: ModelOption[] | null; defaultModel: string | null; customIds: string[] } | null>(null);
  useEffect(() => {
    let alive = true;
    api
      .adapterModels(adapterId)
      .then((res) => {
        if (alive) setCatalog({ adapterId, models: res.models, defaultModel: res.defaultModel, customIds: res.customIds ?? [] });
      })
      .catch(() => alive && setCatalog({ adapterId, models: null, defaultModel: null, customIds: [] }));
    return () => {
      alive = false;
    };
  }, [api, adapterId]);
  // Einmal je Agent: der Default kommt nur, wenn nichts gewählt ist — „Standard des Harness“ bleibt leer.
  const prefilled = useRef<string | null>(null);
  useEffect(() => {
    if (catalog?.adapterId !== adapterId || prefilled.current === adapterId) return;
    prefilled.current = adapterId;
    if (!value && catalog.defaultModel) onChange(catalog.defaultModel);
  }, [catalog, adapterId, value]);
  if (catalog?.adapterId !== adapterId) {
    return (
      <select aria-label={label} value={value} disabled>
        <option value="">{t("common.loading_short")}</option>
      </select>
    );
  }
  if (!catalog.models || catalog.models.length === 0) {
    return (
      <input
        type="text"
        aria-label={label}
        value={value}
        placeholder={t("session.harness_default")}
        onInput={(e) => onChange((e.target as HTMLInputElement).value)}
        autocapitalize="off"
        autocorrect="off"
        spellcheck={false}
      />
    );
  }
  return (
    <select aria-label={label} value={catalog.models.some((m) => m.id === value) ? value : ""} onChange={(e) => onChange((e.target as HTMLSelectElement).value)}>
      <option value="">{t("session.harness_default")}</option>
      {catalog.models.map((m) => (
        <option key={m.id} value={m.id}>
          {m.label ?? m.id}
          {m.id === catalog.defaultModel ? t("newsession.default_suffix") : ""}
          {catalog.customIds.includes(m.id) ? t("newsession.own_suffix") : ""}
        </option>
      ))}
    </select>
  );
}
