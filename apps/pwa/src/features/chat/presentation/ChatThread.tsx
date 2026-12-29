import { Markdown, type FileLinkContext } from "../../../shared/ui/Markdown.tsx";
import { cardsOf, type ChatFile } from "../domain/files.ts";
import type { ChatFilesView } from "../application/use-chat-files.ts";
import { tChat, tChatDynamic } from "../i18n.ts";
import type { ChatFollowUpId } from "../domain/followups.ts";
import { NO_PROVENANCE, type Provenance, type ProvenanceFact } from "../domain/provenance.ts";
import type { ChatStatusId } from "../domain/status.ts";
import type { ChatLive } from "../domain/live-text.ts";
import type { ChatSource } from "../domain/sources.ts";
import type { ChatAnswer, ChatEntry, ChatQuestion } from "../domain/transcript.ts";
import { attachmentLabel } from "../domain/attachments.ts";
import { shownTime } from "./moment.ts";
import type { ChatReadProblem, ChatReadView } from "../application/use-chat-read.ts";
import { AttachmentChip } from "./AttachmentChip.tsx";
import { ChatFileCards } from "./ChatFiles.tsx";
import { ChatIcon } from "./ChatIcon.tsx";
import { ChatStatusText } from "./ChatStatusText.tsx";
import type { Zusammenfassung } from "../domain/schaetzung.ts";
import { splitFollowUpLine } from "../domain/followup-line.ts";

function readProblemText(problem: ChatReadProblem): "chat.read_unavailable" | "chat.read_busy" | "chat.read_failed" {
  if (problem.reason === "unavailable") return "chat.read_unavailable";
  if (problem.reason === "busy") return "chat.read_busy";
  return "chat.read_failed";
}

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
  /** Der Teiltext, der gerade schon feststeht — die wachsende Antwort. */
  live: ChatLive;
  status: ChatStatusId;
  /** Die laufende Zusammenfassung — seit wann und auf welcher Grundlage; sonst `null`. */
  zusammenfassung?: Zusammenfassung | null;
  busy: boolean;
  loading: boolean;
  sources: ChatSource[];
  followUps: ChatFollowUpId[];
  /** Weiterfragen aus der Zusatzanfrage des Hubs (Plan Schritt 9) — nur bei Lücke gefüllt. */
  zusatz?: readonly string[];
  canInterrupt: boolean;
  /** Die belegte Herkunft der letzten Antwort — leere Liste heißt: nichts zu belegen. */
  why: Provenance;
  onFollowUp(prompt: string): void;
  onStop(): void;
  onSources(): void;
  /** Ein Anhang der Frage: Adresse zum Öffnen und Bild für die Vorschau. */
  attachmentHref: (attachmentId: string) => string;
  attachmentSrc?: (attachmentId: string) => Promise<string | null>;
  /** Dateien und Bilder der eigenen Unterhaltung — Pfade in der Antwort werden lebendig. */
  links: ((files: readonly ChatFile[]) => FileLinkContext) | null;
  saving: ChatFilesView;
  copiedSeq: number | null;
  copyFailedSeq: number | null;
  onCopy(seq: number, text: string): void;
  read: ChatReadView;
  onSpeak(seq: number, text: string): void;
}

const ENTRY_STATUS: Partial<Record<ChatStatusId, true>> = {
  thinking: true,
  working: true,
  searching: true,
  reading: true,
  running: true,
  writing: true,
  sending: true,
  approval: true,
  paused: true,
};

function Chip({ chip }: { chip: ChatQuestion["attachments"][number] }) {
  return (
    <span class="chat-chip" title={chip.mimeType}>
      {attachmentLabel({ name: chip.name, mimeType: chip.mimeType, bytes: chip.bytes })}
    </span>
  );
}

function Answer({
  answer,
  sources,
  followUps,
  zusatz,
  why,
  onFollowUp,
  onSources,
  links,
  saving,
  copied,
  copyFailed,
  onCopy,
  read,
  onSpeak,
}: {
  answer: ChatAnswer;
  sources: ChatSource[];
  followUps: ChatFollowUpId[];
  zusatz?: readonly string[];
  why: Provenance;
  onFollowUp(prompt: string): void;
  onSources(): void;
  links: ChatThreadProps["links"];
  saving: ChatFilesView;
  copied: boolean;
  copyFailed: boolean;
  onCopy(seq: number, text: string): void;
  read: ChatReadView;
  onSpeak(seq: number, text: string): void;
}) {
  const speaking = read.activeSeq === answer.seq && (read.phase === "playing" || read.phase === "loading");
  const loading = read.phase === "loading";
  return (
    <div class="chat-entry chat-answer">
      <time class="chat-when" datetime={answer.ts}>{shownTime(answer.ts)}</time>
      <Markdown class="chat-answer-text" text={answer.text} fileLinks={links?.(answer.files)} />
      <ChatFileCards files={cardsOf(answer.text, answer.files)} view={saving} />
      <div class="chat-answer-tools">
        <button class="chat-answer-tool" type="button" onClick={() => onCopy(answer.seq, answer.text)}>
          <ChatIcon name="copy" />
          <span>{copied ? tChat("chat.copied") : tChat("chat.copy")}</span>
        </button>
        <button
          class={`chat-answer-tool${speaking ? " is-on" : ""}`}
          type="button"
          aria-pressed={speaking}
          disabled={loading && !speaking}
          onClick={() => onSpeak(answer.seq, answer.text)}
        >
          <ChatIcon name="speaker" />
          <span>
            {read.activeSeq === answer.seq && read.phase === "loading"
              ? tChat("chat.read_loading")
              : speaking
                ? tChat("chat.read_stop")
                : tChat("chat.read")}
          </span>
        </button>
      </div>
      {copyFailed && <p class="chat-answer-note">{tChat("chat.copy_failed")}</p>}
      {speaking && read.truncated && <p class="chat-answer-note">{tChat("chat.read_truncated")}</p>}
      {read.problem?.seq === answer.seq && <p class="chat-answer-note">{tChat(readProblemText(read.problem))}</p>}
      {sources.length > 0 && (
        <div class="chat-sources">
          <span class="chat-sources-label">{tChat("chat.sources")}</span>
          {sources.map((source) =>
            /^https?:\/\//i.test(source.url) ? (
              <a class="chat-source" href={source.url} target="_blank" rel="noopener noreferrer nofollow" title={source.host}>
                <ChatIcon name="globe" />
                <span>{source.label}</span>
              </a>
            ) : (
              <span class="chat-source" title={source.host}>
                <ChatIcon name="globe" />
                <span>{source.label}</span>
              </span>
            ),
          )}
        </div>
      )}
      {why.summary.length > 0 || why.facts.length > 0 || why.technical.length > 0 ? (
        <details class="chat-why">
          <summary>{tChat("chat.why")}</summary>
          {why.summary.length > 0 ? (
            <div class="chat-why-summary">
              {why.summary.map((id) => (
                <span class="chat-why-did" key={id}>
                  {tChatDynamic(`chat.why_${id}`)}
                </span>
              ))}
            </div>
          ) : null}
          {why.facts.length > 0 ? (
            <dl class="chat-why-list">
              {why.facts.map((fact) => (
                <div class="chat-why-row" key={fact.id}>
                  <dt>{tChatDynamic(`chat.why_${fact.id}`)}</dt>
                  <dd>{fact.value}</dd>
                </div>
              ))}
            </dl>
          ) : null}
          {why.technical.length > 0 ? (
            <details class="chat-why-tech">
              <summary>{tChat("chat.why_technical")}</summary>
              <dl class="chat-why-list">
                {why.technical.map((fact) => (
                  <div class="chat-why-row" key={fact.id}>
                    <dt>{tChatDynamic(`chat.why_${fact.id}`)}</dt>
                    <dd>{fact.value}</dd>
                  </div>
                ))}
              </dl>
            </details>
          ) : null}
        </details>
      ) : null}
      {(answer.suggestions.length > 0 || (zusatz?.length ?? 0) > 0 || followUps.length > 0) && (
        <div class="chat-followups" role="group" aria-label={tChat("chat.followups_label")}>
          <span class="chat-followups-label">{tChat("chat.followups_label")}</span>
          {/* Die eigenen Vorschläge des Modells passen zum Gesagten; die festen Knöpfe sind der
              Ausweich, wenn das Modell keine gesetzt hat. */}
          <span class="chat-followups-zeile">
            {answer.suggestions.map((suggestion) => (
              <button class="chat-followup" type="button" onClick={() => onFollowUp(suggestion)} key={suggestion}>
                <span class="chat-followup-text">{suggestion}</span>
                <span class="chat-followup-pfeil" aria-hidden="true" />
              </button>
            ))}
            {answer.suggestions.length > 0 || (zusatz?.length ?? 0) > 0
              ? (zusatz ?? []).map((frage) => (
                  <button class="chat-followup" type="button" onClick={() => onFollowUp(frage)} key={frage}>
                    <span class="chat-followup-text">{frage}</span>
                    <span class="chat-followup-pfeil" aria-hidden="true" />
                  </button>
                ))
              : followUps.map((id) => (
                  <button class="chat-followup" type="button" onClick={() => onFollowUp(tChatDynamic(`chat.fu_${id}`))} key={id}>
                    <span class="chat-followup-text">{tChatDynamic(`chat.fu_${id}`)}</span>
                    <span class="chat-followup-pfeil" aria-hidden="true" />
                  </button>
                ))}
          </span>
        </div>
      )}
    </div>
  );
}

export function ChatThread(props: ChatThreadProps) {
  const { entries, pending, live, status, zusammenfassung, busy, loading, sources, followUps, zusatz, canInterrupt, why } = props;
  let lastAnswer = -1;
  for (let i = 0; i < entries.length; i += 1) if (entries[i]?.kind === "answer") lastAnswer = i;
  return (
    <div class="chat-thread">
      {entries.map((entry, index) =>
        entry.kind === "question" ? (
          <div class="chat-entry chat-question" key={`f${entry.seq}`}>
            <p class="chat-question-text">{entry.text}</p>
            <time class="chat-when" datetime={entry.ts}>{shownTime(entry.ts)}</time>
            {entry.attachments.length > 0 && (
              <div class="chat-chips">
                {entry.attachments.map((chip) => (
                  <AttachmentChip key={chip.id} chip={chip} href={props.attachmentHref(chip.id)} src={props.attachmentSrc} />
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
            zusatz={index === lastAnswer ? zusatz : undefined}
            why={index === lastAnswer ? why : NO_PROVENANCE}
            onFollowUp={props.onFollowUp}
            onSources={props.onSources}
            links={props.links}
            saving={props.saving}
            copied={props.copiedSeq === entry.seq}
            copyFailed={props.copyFailedSeq === entry.seq}
            onCopy={props.onCopy}
            read={props.read}
            onSpeak={props.onSpeak}
          />
        ),
      )}
      {pending.map((entry) => (
        <div class="chat-entry chat-question is-pending" key={`p${entry.ts}`}>
          <p class="chat-question-text">{entry.text}</p>
          <span class="chat-pending">{tChat("chat.pending")}</span>
        </div>
      ))}
      {/* Die Vorschlagszeile des Modells bleibt beim Schreiben verborgen; die Knöpfe kommen
          erst mit der fertigen Antwort, damit niemand eine halbe Zeile tippt. */}
      {splitFollowUpLine(live.text).text !== "" && (
        <div class="chat-entry chat-answer is-live">
          <Markdown class="chat-answer-text" text={splitFollowUpLine(live.text).text} fileLinks={props.links?.([])} />
        </div>
      )}
      {(() => {
        const hasAnswer = entries.some((entry) => entry.kind === "answer");
        if (!busy && !loading && status === "done" && hasAnswer) return null;
        return (
          <div class={`chat-status${status === "done" ? " is-done" : ""}`} aria-live="polite">
            {ENTRY_STATUS[status] === true && <span class="chat-status-dot" aria-hidden="true" />}
            {live.text !== "" ? null : loading ? (
              <span>{tChat("chat.loading")}</span>
            ) : (
              <ChatStatusText status={status} zusammenfassung={zusammenfassung ?? null} />
            )}
            {busy && canInterrupt && (
              <button class="chat-stop" type="button" onClick={() => props.onStop()}>
                {tChat("chat.stop")}
              </button>
            )}
          </div>
        );
      })()}
    </div>
  );
}
