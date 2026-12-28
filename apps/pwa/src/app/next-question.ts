export interface QuestionRef {
  sessionId: string;
  /** `null`: dieser Hub. */
  hostId: string | null;
}

/**
 * EPIC-P128 T128.12 (AC-P128-12): Sessions, in denen jemand auf eine Antwort wartet, älteste Anfrage zuerst. Fremde
 * Hosts melden nur den Zustand ihrer Session, sie stehen dahinter. Die Anfragen kommen seltener als der Zustand: läuft
 * die Session schon weiter, ist ihre Anfrage beantwortet.
 */
export function waitingRefs(
  approvals: readonly { sessionId: string; createdAt: string; status: string }[],
  sessions: readonly { id: string; hostId?: string | null; status: string; archived?: boolean }[],
  remoteHost: (hostId: string | null | undefined) => string | null,
): QuestionRef[] {
  const goesOn = (id: string) => sessions.some((s) => s.id === id && remoteHost(s.hostId) === null && s.status !== "waiting_approval");
  const own = approvals.filter((a) => a.status === "pending" && !goesOn(a.sessionId)).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const refs = [
    ...own.map((a): QuestionRef => ({ sessionId: a.sessionId, hostId: null })),
    ...sessions.filter((s) => s.status === "waiting_approval" && !s.archived).map((s): QuestionRef => ({ sessionId: s.id, hostId: remoteHost(s.hostId) })),
  ];
  return refs.filter((ref, i) => refs.findIndex((r) => same(r, ref)) === i);
}

const same = (a: QuestionRef, b: QuestionRef) => a.sessionId === b.sessionId && a.hostId === b.hostId;

/** Reihum: nach der gerade gewählten Session die nächste, sonst die erste. */
export function nextWaiting(refs: readonly QuestionRef[], here: QuestionRef | null): QuestionRef | null {
  if (refs.length === 0) return null;
  const at = here ? refs.findIndex((r) => same(r, here)) : -1;
  return refs[(at + 1) % refs.length]!;
}
