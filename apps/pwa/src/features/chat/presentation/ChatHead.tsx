import { useCallback, useState } from "preact/hooks";
import { useChatFrame } from "../application/frame-context.ts";
import type { ChatConversationState } from "../application/conversation.ts";
import type { ChatFilesView } from "../application/use-chat-files.ts";
import type { ChatFile } from "../domain/files.ts";
import { chatHeadState } from "../domain/head.ts";
import { isBusy } from "../domain/status.ts";
import { lastAnswerOf } from "../domain/transcript.ts";
import { tChat, tChatDynamic } from "../i18n.ts";
import { ChatIcon } from "./ChatIcon.tsx";
import { ChatEffortIcon } from "./ChatEffort.tsx";
import type { EffortChoice } from "../domain/denkaufwand.ts";
import { shownTime } from "./moment.ts";

/** Jede Datei einmal, die jüngste Fassung zuerst. */
function latestFiles(state: ChatConversationState): ChatFile[] {
  const files = new Map<string, ChatFile>();
  for (const entry of state.entries) if (entry.kind === "answer") for (const file of entry.files) files.set(file.path, file);
  return [...files.values()].reverse().slice(0, 8);
}

/**
 * Der Kopf im einfachen Chat: dieselbe Zeile wie bei den Sessions, aber nur, was Laien brauchen. Kein Git, keine Befehle, keine
 * Tokens. Aussehen, Assistent und der Weg in die Profi-Ansicht stehen aufgeklappt.
 */
export function ChatHead(props: {
  state: ChatConversationState;
  railOpen: boolean;
  runtimeLabel: string;
  canInterrupt: boolean;
  saving: ChatFilesView;
  onStop: () => void;
  onHistory: () => void;
  onAppearance: () => void;
  onRuntime: () => void;
  /** Denkstufe dieses Gespraechs (ADR-0158). `levels` leer = nichts anzubieten, dann fehlt das Icon. */
  effort: EffortChoice;
  onEffort(effort: string | null): void;
}) {
  const ports = useChatFrame();
  const { Bar, Plan, Actions, Action } = ports.head;
  const { state } = props;
  const [open, setOpen] = useState(false);
  const toggle = useCallback((on: boolean) => setOpen(on), []);
  const { plan, status } = state;
  const last = lastAnswerOf(state.entries)?.ts ?? null;
  const left = plan ? plan.total - plan.done : 0;
  const head = chatHeadState(status, last, left);
  const busy = isBusy(status) && status !== "approval";
  const fresh = state.entries.length === 0 && state.pending.length === 0;
  const files = latestFiles(state);
  const then = (run: () => void) => (): void => { setOpen(false); run(); };
  const live =
    fresh && !busy ? tChat("chat.head_ready")
    : busy && plan?.current ? plan.current
    : (head === "done" || head === "quiet") && left > 0 ? tChat("chat.head_left", { n: left })
    : (head === "done" || head === "quiet") && last !== null ? tChat("chat.head_done_at", { time: shownTime(last) })
    : tChat(`chat.status_${status}`);
  const showApproval = (): void => document.querySelector(".chat-approvals")?.scrollIntoView({ block: "center", behavior: "smooth" });
  return (
    <Bar
      state={head}
      percent={plan ? Math.round((plan.done / plan.total) * 100) : null}
      mark={fresh && !busy ? <span class="brand-cube" aria-hidden="true" /> : undefined}
      action={head === "asks" ? { label: tChat("chat.head_look"), run: showApproval } : busy && props.canInterrupt ? { label: tChat("chat.stop"), run: props.onStop } : undefined}
      title={fresh ? tChat("chat.head_new") : (state.session?.title ?? tChat("chat.thread"))}
      live={live}
      count={busy && plan ? { done: plan.done, total: plan.total } : null}
      open={open}
      onOpen={toggle}
      ask={head === "asks" && <button class="head-ask-btn" type="button" onClick={showApproval}>{tChat("chat.head_look")}</button>}
      views={
        <span class="head-tools">
          <ChatEffortIcon choice={props.effort} onEffort={props.onEffort} />
          <button type="button" aria-label={tChat("chat.history")} aria-pressed={props.railOpen} title={tChat(props.railOpen ? "chat.history_collapse" : "chat.history_expand")} onClick={then(props.onHistory)}>
            <ChatIcon name="history" /><span>{tChat("chat.history")}</span>
          </button>
          <button type="button" aria-label={tChat("chat.new_chat")} title={tChat("chat.new_chat")} onClick={then(() => ports.newChat())}>
            <ChatIcon name="plus" /><span>{tChat("chat.new_chat")}</span>
          </button>
          {/* Wo die Seitenleiste in den Chat führt, steht der Rückweg sichtbar; am schmalen Handy im aufgeklappten Kopf (BUG-0525). */}
          <button class="chat-back" type="button" aria-label={tChat("chat.head_back")} title={tChat("chat.head_back")} onClick={() => ports.openClassic()}>
            <ChatIcon name="chevronLeft" /><span>{tChat("chat.head_back")}</span>
          </button>
        </span>
      }
      lead={busy && props.canInterrupt ? <div class="head-acts"><button class="stop-btn" type="button" onClick={then(props.onStop)}>{tChat("chat.stop")}</button></div> : null}
    >
      {plan ? <Plan tasks={plan.tasks} /> : <section class="head-plan"><h2>{tChat("chat.head_tasks")}</h2><p class="dim">{tChat("chat.head_no_tasks")}</p></section>}
      <section class="head-facts" aria-label={tChat("chat.head_files")}>
        <h2>{tChat("chat.head_files")}</h2>
        {files.length === 0 ? <p class="dim">{tChat("chat.head_no_files")}</p> : (
          <ul class="head-files">
            {files.map((file) => (
              <li key={file.path}>
                <button type="button" aria-label={tChat("chat.file_save_name", { name: file.name })} onClick={() => props.saving.save(file)}>
                  <ChatIcon name={file.image ? "image" : "summarize"} /><span>{file.name}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <div class="head-foot">
        <Actions label={tChat("chat.head_settings")}>
          <Action icon="aussehen" label={tChat("chat.head_appearance")} hint={tChat("chat.head_appearance_hint")} onClick={then(props.onAppearance)} />
          <Action icon="assistent" label={tChat("chat.head_assistant")} hint={props.runtimeLabel} onClick={then(props.onRuntime)} />
          <Action icon="profi" label={tChat("chat.head_classic")} hint={tChat("chat.head_classic_hint")} data-testid="chat-classic" onClick={() => ports.openClassic()} />
        </Actions>
      </div>
    </Bar>
  );
}
