import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import type { AccessProposalRecord, AccessState } from "@ancientvoid/contracts";
import type { AccessWindow } from "./ports.ts";
import { useAccessFrame } from "./frame-context.ts";
import { outcomeOf, type ProposalOutcome } from "../domain/proposal-outcome.ts";

export type EntryState =
  /** Set up and answering: the form can be opened. */
  | { kind: "ready"; origin: string }
  /** Set up, but nothing answers there. */
  | { kind: "silent"; origin: string }
  /** Not set up at this hub — or there is no broker. */
  | { kind: "missing" }
  | { kind: "unmatched"; hubs: string[] }
  /** The hub did not answer; nothing is claimed. */
  | { kind: "unknown" };

type ProposalPhase =
  | "idle"
  /** The browser did not let the window open. */
  | "blocked"
  /** The form is open in its own window. */
  | "opened"
  /** The person closed the window without storing anything. */
  | "closed"
  /** The form stored something and said so; the hub now stores and probes. */
  | "reported";

/** What the broker's view says about the entry origin; nothing is claimed while it does not answer. */
export function entryStateOf(state: AccessState | null, appOrigin?: string): EntryState {
  const broker = state?.broker;
  if (!state) return { kind: "unknown" };
  if (!broker?.reachable || !broker.entry) return { kind: "missing" };
  const ways = [broker.entry, ...(broker.entry.also ?? [])];
  // Ältere Hubs liefern nur bei weiteren Netzen die App-Adresse mit.
  const way = ways.find((item) => item.hubOrigin === appOrigin && appOrigin !== undefined)
    ?? (!appOrigin || (!broker.entry.hubOrigin && !broker.entry.also?.length) ? broker.entry : null);
  if (!way) return { kind: "unmatched", hubs: ways.flatMap((item) => item.hubOrigin ?? []) };
  return way.ready ? { kind: "ready", origin: way.origin } : { kind: "silent", origin: way.origin };
}

/** What the entry origin's page says after storing: `{ source: "av-entry", type: "access.stored", name }`. */
export function isEntryStoredMessage(data: unknown): boolean {
  return typeof data === "object" && data !== null && "source" in data && data.source === "av-entry" && "type" in data && data.type === "access.stored";
}

export interface EntryView {
  entry: EntryState;
  /** null: the hub did not answer (or knows no proposals route). */
  proposals: AccessProposalRecord[] | null;
  refresh(): Promise<void>;
}

/** After the form reported, the hub is asked every two seconds, this often: a minute. */
const POLLS = 30;

/**
 * EPIC-P124 T124.5: what the dialog and the settings need — whether the entry origin answers and
 * which proposals the hub keeps. Both come from the hub, never from a build-time setting: what the
 * broker reports is what counts (AC-P124-5).
 */
export function useAccessEntry(): EntryView {
  const { api } = useAccessFrame();
  const [view, setView] = useState<Pick<EntryView, "entry" | "proposals">>({ entry: { kind: "unknown" }, proposals: null });

  const refresh = useCallback(async (): Promise<void> => {
    const [state, proposals] = await Promise.all([
      api.accessState().then((answer) => answer.data, () => null),
      api.accessProposals().then((answer) => answer.data, () => null),
    ]);
    setView({ entry: entryStateOf(state, globalThis.location?.origin), proposals });
  }, [api]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { ...view, refresh };
}

export interface ProposalFlow {
  entry: EntryState;
  frame: { current: HTMLIFrameElement | null };
  /** The hub's record of the proposal — or what rejecting made of it. */
  record: AccessProposalRecord | null;
  outcome: ProposalOutcome;
  phase: ProposalPhase;
  /** The form reported, but a minute of asking did not show "stored and probed". */
  gaveUp: boolean;
  busy: boolean;
  /** Why the hub did not reject; empty when it went well. */
  failure: string;
  /** Opens the entry origin at `url` in its own window. */
  openForm(url: string): void;
  reject(): Promise<void>;
}

/** Nur der eingebettete Vermittler oder das ausdrücklich geöffnete Fenster meldet die Ablage. */
export function useProposalFlow(proposalId: string | null): ProposalFlow {
  const { api, shell } = useAccessFrame();
  const { entry, proposals, refresh } = useAccessEntry();
  const [decided, setDecided] = useState<AccessProposalRecord | null>(null);
  const [phase, setPhase] = useState<ProposalPhase>("idle");
  const [gaveUp, setGaveUp] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const frame = useRef<HTMLIFrameElement | null>(null);
  const opened = useRef<AccessWindow | null>(null);

  const record = decided ?? (proposalId !== null ? (proposals?.find((proposal) => proposal.id === proposalId) ?? null) : null);
  const settled = record !== null && (record.state === "rejected" || (record.state === "stored" && record.probe !== null));
  // The form is open and said so; the hub has not answered "stored and probed" yet: keep asking.
  const watching = phase === "reported" && proposalId !== null && !gaveUp && !settled;

  useEffect(() => {
    if (!watching) return;
    let stopped = false;
    let polls = 0;
    const tick = async (): Promise<void> => {
      await refresh();
      if (stopped) return;
      polls += 1;
      if (polls >= POLLS) setGaveUp(true);
    };
    void tick();
    const timer = globalThis.setInterval(() => void tick(), 2000);
    return () => {
      stopped = true;
      globalThis.clearInterval(timer);
    };
  }, [watching, refresh]);

  const origin = entry.kind === "ready" ? entry.origin : null;
  useEffect(() => {
    if (origin === null) return;
    const onMessage = (event: MessageEvent): void => {
      if (!event.source || event.origin !== origin || !isEntryStoredMessage(event.data)) return;
      if (event.source !== frame.current?.contentWindow && event.source !== opened.current) return;
      setPhase("reported");
    };
    globalThis.addEventListener("message", onMessage);
    return () => globalThis.removeEventListener("message", onMessage);
  }, [origin]);

  useEffect(() => {
    if (phase !== "opened") return;
    const timer = globalThis.setInterval(() => {
      if (opened.current?.closed) setPhase("closed");
    }, 500);
    return () => globalThis.clearInterval(timer);
  }, [phase]);

  // The form did its work: the window can go, the result stands in the dialog.
  const finished = phase === "reported" && !watching;
  useEffect(() => {
    if (!finished) return;
    opened.current?.close();
    opened.current = null;
  }, [finished]);

  const openForm = useCallback(
    (url: string): void => {
      opened.current = shell.openWindow(url);
      setGaveUp(false);
      setPhase(opened.current ? "opened" : "blocked");
    },
    [shell],
  );

  const reject = useCallback(async (): Promise<void> => {
    if (proposalId === null) return;
    setBusy(true);
    setFailure("");
    try {
      setDecided(await api.rejectProposal(proposalId));
    } catch (err) {
      setFailure(err instanceof Error ? err.message : String(err));
    }
    setBusy(false);
  }, [api, proposalId]);

  return { entry, frame, record, outcome: outcomeOf(record), phase, gaveUp, busy, failure, openForm, reject };
}
