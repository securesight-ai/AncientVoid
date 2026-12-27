import { Markdown } from "../../../shared/ui/Markdown.tsx";
import { tChat, tChatDynamic } from "../i18n.ts";
import type { ChatFollowUpId } from "../domain/followups.ts";
import type { ProvenanceFact } from "../domain/provenance.ts";
import type { ChatStatusId } from "../domain/status.ts";
import type { ChatSource } from "../domain/sources.ts";
import type { ChatAnswer, ChatEntry, ChatQuestion } from "../domain/transcript.ts";
import { attachmentLabel } from "../domain/attachments.ts";

/**
 * Chat-Fassade WP3 — der Gesprächsteil der Fläche.
 *
 * Zu sehen sind ausschließlich Frage, eine Statuszeile in Alltagssprache und die Antwort.
 * Denken, Werkzeuge und Systemzeilen des Hubs erreichen diese Datei gar nicht — die Domäne
 * hat sie aussortiert. Anhänge stehen als Chips, Quellen als Pills, Vorschläge als Knöpfe.
 */
export interface ChatThreadProps {
  entries: ChatEntry[];
  pending: ChatQuestion[];
  status: ChatStatusId;
  busy: boolean;
  loading: boolean;
  sources: ChatSource[];
  followUps: ChatFollowUpId[];
  canInterrupt: boolean;
  /** Die belegte Herkunft der letzten Antwort — leere Liste heißt: nichts zu belegen. */
  why: ProvenanceFact[];
  onFollowUp(prompt: string): void;
  onStop(): void;
}

const ENTRY_STATUS: Partial<Record<ChatStatusId, true>> = { thinking: true, working: true, writing: true, sending: true, approval: true, paused: true };

function Chip({ chip }: { chip: ChatQuestion["attachments"][number] }) {
  return (
    <span class="chat-chip" title={chip.mimeType}>
      {attachmentLabel({ name: chip.name, mimeType: chip.mimeType, bytes: chip.bytes })}
    </span>
  );
}

function Answer({ answer, sources, followUps, why, onFollowUp }: { answer: ChatAnswer; sources: ChatSource[]; followUps: ChatFollowUpId[]; why: ProvenanceFact[]; onFollowUp(prompt: string): void }) {
  return (
    <div class="chat-entry chat-answer">
      <Markdown class="chat-answer-text" text={answer.text} />
      {sources.length > 0 && (
        <div class="chat-sources">
          <span class="chat-sources-label">{tChat("chat.sources")}</span>
          {sources.map((source) => (
            <a class="chat-source" href={source.url} target="_blank" rel="noreferrer noopener">
              {source.label}
            </a>
          ))}
        </div>
      )}
      {why.length > 0 && (
        <details class="chat-why">
          <summary>{tChat("chat.why")}</summary>
          <dl class="chat-why-list">
            {why.map((fact) => (
              <div class="chat-why-row" key={fact.id}>
                <dt>{tChatDynamic(`chat.why_${fact.id}`)}</dt>
                <dd>{fact.value}</dd>
              </div>
            ))}
          </dl>
        </details>
      )}
      {followUps.length > 0 && (
        <div class="chat-followups">
          {followUps.map((id) => (
            <button class="chat-followup" type="button" onClick={() => onFollowUp(tChatDynamic(`chat.fu_${id}`))}>
              {tChatDynamic(`chat.fu_${id}`)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function ChatThread(props: ChatThreadProps) {
  const { entries, pending, status, busy, loading, sources, followUps, canInterrupt, why } = props;
  // Quellen, Vorschläge und Herkunft gehören zur letzten Antwort — auch dann, darunter
  // schon die nächste Frage steht (etwa nach einer unterbrochenen Folgefrage).
  let lastAnswer = -1;
  for (let i = 0; i < entries.length; i += 1) if (entries[i]?.kind === "answer") lastAnswer = i;
  return (
    <div class="chat-thread">
      {entries.map((entry, index) =>
        entry.kind === "question" ? (
          <div class="chat-entry chat-question" key={`f${entry.seq}`}>
            <p class="chat-question-text">{entry.text}</p>
            {entry.attachments.length > 0 && (
              <div class="chat-chips">
                {entry.attachments.map((chip) => (
                  <Chip key={chip.id} chip={chip} />
                ))}
              </div>
            )}
          </div>
        ) : (
          <Answer
            key={`a${entry.seq}`}
            answer={entry}
            sources={index === lastAnswer ? sources : []}
            followUps={index === lastAnswer ? followUps : []}
            why={index === lastAnswer ? why : []}
            onFollowUp={props.onFollowUp}
          />
        ),
      )}
      {pending.map((entry) => (
        <div class="chat-entry chat-question is-pending" key={`p${entry.ts}`}>
          <p class="chat-question-text">{entry.text}</p>
          <span class="chat-pending">{tChat("chat.pending")}</span>
        </div>
      ))}
      <div class="chat-status" aria-live="polite">
        {loading ? (
          <span>{tChat("chat.loading")}</span>
        ) : (
          <span>{tChatDynamic(`chat.status_${status}`)}</span>
        )}
        {busy && canInterrupt && (
          <button class="chat-stop" type="button" onClick={() => props.onStop()}>
            {tChat("chat.stop")}
          </button>
        )}
      </div>
      {ENTRY_STATUS[status] === true && <span class="chat-status-dot" aria-hidden="true" />}
    </div>
  );
}
