import { useState } from "preact/hooks";
import type { ChatEngine, ChatEnginesView } from "@ancientvoid/contracts";
import { ConfirmDialog } from "../../../shared/ui/index.ts";
import type { ChatMachine } from "../application/use-chat-machine.ts";
import { startingEngine } from "../domain/machine.ts";
import { tChat } from "../i18n.ts";

/** Auf die Minute genügt: Der letzte Start ist ein Anhalt, keine Zusage. */
function durationOf(engine: ChatEngine): string {
  if (engine.usualMs === null) return tChat("chat.machine_duration_unknown");
  const count = Math.max(1, Math.round(engine.usualMs / 60_000));
  return count === 1 ? tChat("chat.machine_duration_one") : tChat("chat.machine_duration", { count });
}

const STATE_LABEL = { running: "chat.machine_running", starting: "chat.machine_starting" } as const;

/** ADR-0199: welches Modell auf dem Rechner läuft, und der Wechsel dorthin — samt dem, was er kostet. */
export function ChatMachineField({ view, machine, busy }: { view: ChatEnginesView; machine: ChatMachine; busy: number }) {
  const { chosen, sending, failure } = machine;
  const [asking, setAsking] = useState(false);
  const starting = startingEngine(view);
  const current = starting ?? view.engines.find((engine) => engine.state === "running") ?? null;
  const target = view.engines.find((engine) => engine.id === chosen && engine.state === "off") ?? null;

  return (
    <div class="chat-machine">
      <label class="chat-runtime-field">
        <span class="chat-runtime-caption">{tChat("chat.machine")}</span>
        <select
          class="chat-runtime-select"
          value={target?.id ?? current?.id ?? ""}
          disabled={starting !== null || sending}
          onChange={(e) => machine.choose((e.target as HTMLSelectElement).value || null)}
        >
          {current === null && <option value="">{tChat("chat.machine_none")}</option>}
          {view.engines.map((engine) => (
            <option key={engine.id} value={engine.id}>{engine.state === "off" ? engine.label : tChat(STATE_LABEL[engine.state], { model: engine.label })}</option>
          ))}
        </select>
      </label>
      {starting !== null && <div class="chat-runtime-note" role="status">{tChat("chat.machine_wait", { model: starting.label, duration: durationOf(starting) })}</div>}
      {failure !== null && <div class="chat-runtime-note" role="alert">{tChat("chat.machine_failed")} {failure}</div>}
      {target !== null && starting === null && (
        <div class="chat-sheet-actions">
          <button class="chat-new" type="button" disabled={sending} onClick={() => setAsking(true)}>{tChat("chat.machine_start", { model: target.label })}</button>
        </div>
      )}
      {target !== null && (
        <ConfirmDialog
          open={asking}
          onClose={() => setAsking(false)}
          onConfirm={() => { setAsking(false); machine.start(target); }}
          title={tChat("chat.machine_confirm_title", { model: target.label })}
          body={[
            current === null ? null : tChat("chat.machine_confirm_stops", { model: current.label }),
            tChat("chat.machine_confirm_body", { duration: durationOf(target) }),
            busy > 0 ? tChat("chat.machine_confirm_busy", { count: busy }) : null,
          ].filter(Boolean).join(" ")}
          confirmLabel={tChat("chat.machine_confirm")}
        />
      )}
    </div>
  );
}
