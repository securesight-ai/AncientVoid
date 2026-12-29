import { useMemo, useState } from "preact/hooks";
import { ConfirmDialog } from "../../../shared/ui/index.ts";
import { formatDuration, type ChatRuntimeDisplay, type ChatRuntimeTarget } from "../domain/runtime.ts";
import { tChat } from "../i18n.ts";

const PERMISSION_LABEL: Record<string, "chat.settings_mode_auto" | "chat.settings_mode_manual" | "chat.settings_mode_plan" | "chat.settings_mode_edits" | "chat.settings_mode_dont_ask" | "chat.settings_mode_allow_all"> = {
  auto: "chat.settings_mode_auto",
  manual: "chat.settings_mode_manual",
  plan: "chat.settings_mode_plan",
  acceptEdits: "chat.settings_mode_edits",
  dontAsk: "chat.settings_mode_dont_ask",
  bypassPermissions: "chat.settings_mode_allow_all",
};

const EFFORT_LABEL: Record<string, "chat.effort_none" | "chat.effort_low" | "chat.effort_medium" | "chat.effort_high" | "chat.effort_xhigh" | "chat.effort_max"> = {
  none: "chat.effort_none",
  off: "chat.effort_none",
  minimal: "chat.effort_low",
  low: "chat.effort_low",
  medium: "chat.effort_medium",
  high: "chat.effort_high",
  xhigh: "chat.effort_xhigh",
  max: "chat.effort_max",
  maximal: "chat.effort_max",
};

function estimateText(target: ChatRuntimeTarget): string {
  const parts: string[] = [];
  if (target.live > 0) parts.push(tChat("chat.runtime_busy", { count: target.live }));
  if (target.medianMs !== null) parts.push(tChat("chat.runtime_median", { duration: formatDuration(target.medianMs) }));
  if (target.startupMs !== null) parts.push(tChat("chat.runtime_startup", { duration: formatDuration(target.startupMs) }));
  if (target.estimateMs === null) {
    return parts.length === 0 ? tChat("chat.runtime_unknown") : `${tChat("chat.runtime_unknown")} · ${parts.join(" · ")}`;
  }
  if (target.estimateMs === 0) return parts.length === 0 ? tChat("chat.runtime_free") : `${tChat("chat.runtime_free")} · ${parts.join(" · ")}`;
  return `${tChat("chat.runtime_estimate", { duration: formatDuration(target.estimateMs) })} · ${parts.join(" · ")}`;
}

export function ChatRuntimeSheet({
  display,
  currentPermissionMode,
  permissionModes,
  currentEffort,
  efforts,
  loading,
  onPermission,
  onEffort,
  onModel,
  onHandover,
}: {
  display: ChatRuntimeDisplay;
  currentPermissionMode: string | null;
  permissionModes: readonly string[];
  /** Die gewählte Denkaufwand-Stufe und die Stufen, die dieses Modell nachweislich hat. */
  currentEffort: string | null;
  efforts: readonly string[];
  loading: boolean;
  onPermission(permissionMode: string | null): void;
  onEffort(effort: string | null): void;
  onModel(model: string | null): void;
  onHandover(adapter: string, model: string | null): void;
}) {
  const [targetId, setTargetId] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const target = useMemo(() => display.targets.find((candidate) => candidate.id === targetId) ?? null, [display.targets, targetId]);
  const changeAllowed = target !== null && !(target.sameAdapter && target.model === display.model);
  const estimate = target === null ? "" : estimateText(target);

  const run = (): void => {
    if (target === null) return;
    if (target.sameAdapter) onModel(target.model);
    else onHandover(target.adapter, target.model);
    setConfirmed(false);
  };

  return (
    <section class="chat-sheet chat-runtime-sheet" aria-label={tChat("chat.runtime")}>
      <div class="chat-runtime-current">
        <span>{tChat("chat.runtime_current")}</span>
        <strong>{display.adapterLabel} · {display.modelLabel}</strong>
      </div>

      <div class="chat-sheet-fields">
        {display.targets.length > 0 && (
          <label class="chat-runtime-field">
            <span class="chat-runtime-caption">{tChat("chat.runtime_target")}</span>
            <select
              class="chat-runtime-select"
              value={targetId ?? ""}
              disabled={loading}
              onChange={(e) => setTargetId((e.target as HTMLSelectElement).value || null)}
            >
              <option value="">{loading ? tChat("chat.runtime_loading") : tChat("chat.runtime_target")}</option>
              {display.targets.map((candidate) => (
                <option key={candidate.id} value={candidate.id}>{candidate.label}</option>
              ))}
            </select>
          </label>
        )}
        {efforts.length > 0 && (
          <label class="chat-runtime-field">
            <span class="chat-runtime-caption">{tChat("chat.effort")}</span>
            <select
              class="chat-runtime-select"
              value={currentEffort ?? ""}
              onChange={(e) => {
                const value = (e.target as HTMLSelectElement).value;
                onEffort(value === "" ? null : value);
              }}
            >
              <option value="">{tChat("chat.effort_default")}</option>
              {efforts.map((stufe) => (
                <option key={stufe} value={stufe}>{EFFORT_LABEL[stufe] ? tChat(EFFORT_LABEL[stufe]) : stufe}</option>
              ))}
            </select>
            <span class="chat-runtime-note">{tChat("chat.effort_hint")}</span>
          </label>
        )}
        {permissionModes.length > 0 && (
          <label class="chat-runtime-field">
            <span class="chat-runtime-caption">{tChat("chat.settings_permission")}</span>
            <select
              class="chat-runtime-select"
              value={currentPermissionMode ?? ""}
              onChange={(e) => {
                const value = (e.target as HTMLSelectElement).value;
                onPermission(value === "" ? null : value);
              }}
            >
              <option value="">{tChat("chat.settings_permission_default")}</option>
              {permissionModes.map((mode) => (
                <option key={mode} value={mode}>{PERMISSION_LABEL[mode] ? tChat(PERMISSION_LABEL[mode]) : mode}</option>
              ))}
            </select>
          </label>
        )}
      </div>

      {target !== null && (
        <div class="chat-runtime-estimate">
          <span>{tChat("chat.runtime_wait")}</span>
          <strong>{estimate}</strong>
        </div>
      )}
      {display.targets.length === 0 && <div class="chat-runtime-note">{tChat("chat.runtime_no_targets")}</div>}
      {display.targets.length > 0 && (
        <div class="chat-sheet-actions">
          <button class="chat-new" type="button" disabled={!changeAllowed || target === null} onClick={() => setConfirmed(true)}>
            {target !== null && !target.sameAdapter ? tChat("chat.runtime_handover") : tChat("chat.runtime_apply_model")}
          </button>
        </div>
      )}
      {target !== null && (
        <ConfirmDialog
          open={confirmed}
          onClose={() => setConfirmed(false)}
          onConfirm={run}
          title={target.sameAdapter ? tChat("chat.runtime_confirm_model_title") : tChat("chat.runtime_confirm_handover_title")}
          body={target.sameAdapter
            ? tChat("chat.runtime_confirm_model_body", { estimate })
            : tChat("chat.runtime_confirm_handover_body", { target: target.label })}
          confirmLabel={target.sameAdapter ? tChat("chat.runtime_apply_model") : tChat("chat.runtime_handover")}
        />
      )}
    </section>
  );
}
