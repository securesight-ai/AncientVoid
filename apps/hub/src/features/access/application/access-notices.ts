import { AccessProposalRepeat, detectAccessNeeds, secretGuard, type AccessNeed, type AccessProposalCard, type AccessProposalRecord, type EmittedEvent, type SecretGuard } from "@ancientvoid/contracts";
import { cardSummary, repeatSummary } from "../domain/proposal.ts";
import type { AccessStateSource } from "./ports.ts";

/** What the proposals answer from the event stream of a session (EPIC-P124 T124.4): a card, or the open record when reported again. */
interface AccessProposalCards {
  cardFor(sessionId: string, need: AccessNeed): { card: AccessProposalCard } | { record: AccessProposalRecord } | null;
}

/** Tools whose output is file content: it quotes error messages without having them. */
const READS = /^(?:read|view|cat|open|read_?file|notebookread|view_image|grep|glob|search|find|list|ls|list_dir|codebase_search|file_search|rg|webfetch|web_?fetch|web_?search)$/i;
const MAX_TOOLS = 500;

function strings(value: unknown, into: string[], depth = 0): string[] {
  if (typeof value === "string") into.push(value);
  else if (depth < 6 && typeof value === "object" && value !== null) for (const item of Object.values(value)) strings(item, into, depth + 1);
  return into;
}

export interface AccessNoticesOptions {
  file: AccessStateSource;
  /** Whether this session was already told about the entry (survives restarts). */
  told: (sessionId: string, kind: string, name: string) => boolean;
  /** EPIC-P124 T124.4: where a failing API call to an HTTPS target becomes a card for the person. */
  proposals?: AccessProposalCards;
  guard?: SecretGuard;
}

/**
 * EPIC-P97 T97.2: turns what happens in a session into notices — an access is
 * missing, or a secret showed up that is not stored yet. One per session and
 * name; a notice carries the file's path and the suggested name, never a value.
 */
export class AccessNotices {
  private readonly seen = new Set<string>();
  private readonly tools = new Map<string, string>();
  private readonly options: AccessNoticesOptions;

  constructor(options: AccessNoticesOptions) {
    this.options = options;
  }

  /** Called with the events as the adapter produced them, before redaction. */
  for(sessionId: string, events: readonly EmittedEvent[]): EmittedEvent[] {
    const notices: EmittedEvent[] = [];
    const guard = this.options.guard ?? secretGuard;
    for (const event of events) {
      const payload = (event.payload ?? {}) as { id?: unknown; name?: unknown; toolUseId?: unknown; kind?: unknown };
      if (typeof payload.kind === "string" && payload.kind.startsWith("access.")) continue;
      if (event.type === "tool_use" && typeof payload.id === "string" && typeof payload.name === "string") this.remember(payload.id, payload.name);
      if (event.type !== "user" && event.type !== "tool_use" && event.type !== "tool_result" && event.type !== "error") continue;
      if (event.type === "tool_result" && typeof payload.toolUseId === "string" && READS.test(this.tools.get(payload.toolUseId) ?? "")) continue;
      const text = strings(event.payload, [event.summary]).join("\n");
      const output = event.type === "tool_result" || event.type === "error";
      if (output) {
        for (const need of detectAccessNeeds(text)) this.add(notices, sessionId, "access.needed", need.name, need);
      }
      for (const name of guard.unstored(text, { fromUser: event.type === "user", tokensOnly: output })) {
        this.add(notices, sessionId, "access.secret_seen", name);
      }
    }
    return notices;
  }

  private remember(id: string, name: string): void {
    this.tools.set(id, name);
    if (this.tools.size > MAX_TOOLS) this.tools.delete(this.tools.keys().next().value!);
  }

  private add(notices: EmittedEvent[], sessionId: string, kind: "access.needed" | "access.secret_seen", name: string, need?: AccessNeed): void {
    // Once per session, kind, name — and target: another HTTPS target is another access (EPIC-P124).
    const key = `${sessionId}\n${kind}\n${name}\n${need?.target ?? ""}`;
    if (this.seen.has(key)) return;

    const proposal = need ? this.options.proposals?.cardFor(sessionId, need) : null;
    if (proposal) {
      this.seen.add(key);
      // A card — or the note that there is one already. The editor is no longer the way for this access.
      notices.push(
        "card" in proposal
          ? { type: "system", summary: cardSummary(proposal.card), payload: proposal.card }
          : {
              type: "system",
              summary: repeatSummary(proposal.record),
              payload: AccessProposalRepeat.parse({ kind: "access.proposal.open", proposalId: proposal.record.id, name: proposal.record.name, target: proposal.record.target, repeats: proposal.record.repeats }),
            },
      );
      return;
    }
    // Ein allgemeiner Hinweis darf eine spätere Karte mit konkretem Ziel nicht sperren.
    // Bei stiller Eingabe-Origin bleibt das Ziel für den nächsten Versuch offen.
    const noticeKey = `${sessionId}\n${kind}\n${name}\n`;
    if (this.seen.has(noticeKey)) return;
    this.seen.add(noticeKey);
    if (this.options.told(sessionId, kind, name)) return;
    const { path, names, broker } = this.options.file.state();
    // With the broker, sudo gets no password: the command becomes a rule.
    const rule = broker !== undefined && need?.access === "sudo";
    const present = !rule && names.includes(name);
    const summary = rule
      ? "sudo verlangt ein Passwort — nimm den Befehl als Regel in den Vermittler auf"
      : name === "PRIVATE_KEY"
        ? "Privater Schlüssel gesehen — er gehört in eine eigene Datei"
        : kind === "access.secret_seen"
        ? `Neues Geheimnis gesehen — gehört in die Zugangsdatei, Name ${name}`
        : present
          ? `Zugang scheiterte — Eintrag ${name} in der Zugangsdatei prüfen`
          : `Zugang fehlt — in der Zugangsdatei eintragen, Name ${name}`;
    const payload = { kind, name, path: rule ? broker.rulesPath : path, present, ...(need ? { access: need.access } : {}), ...(rule ? { rule } : {}) };
    notices.push({ type: "system", summary, payload });
  }
}
