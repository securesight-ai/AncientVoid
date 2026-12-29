import { SwarmPlan } from "@ancientvoid/contracts";

/**
 * EPIC-P102 T102.6 (AC-P102-17): Koordinator-Antworten tolerant lesen. Repariert wird nur, was den
 * Inhalt nicht ändert: Kommentare und überzählige Kommas. Abgeschnittenes JSON bleibt unlesbar —
 * es zu schließen verlöre still Aufgaben.
 */

/** Zeichenketten bleiben unberührt: die Alternativen davor fangen sie als Ganzes ein. */
const STRING = String.raw`"(?:\\.|[^"\\])*"`;
const COMMENT = new RegExp(`(${STRING})|//[^\\n]*|/\\*[\\s\\S]*?\\*/`, "g");
const TRAILING_COMMA = new RegExp(`(${STRING})|,(?=\\s*[}\\]])`, "g");

function repairJson(text: string): string {
  const keep = (_match: string, quoted: string | undefined): string => quoted ?? "";
  return text.replace(COMMENT, keep).replace(TRAILING_COMMA, keep);
}

function planCandidates(text: string): string[] {
  const fence = /```(?:swarm|team|orchestration)\s*([\s\S]*?)```/.exec(text);
  const brace = /\{[\s\S]*"tasks"[\s\S]*\}/.exec(text);
  return [fence?.[1], brace?.[0]].filter((candidate): candidate is string => Boolean(candidate));
}

/** JSON-Plan aus einer Koordinator-Antwort lesen: ```swarm …``` Block (Alt-Fences `team`/`orchestration` bleiben lesbar, ADR-0123), sonst erstes {tasks:…}-Objekt. */
export function parsePlan(text: string): SwarmPlan | null {
  for (const candidate of planCandidates(text)) {
    for (const json of [candidate, repairJson(candidate)]) {
      try {
        const parsed = SwarmPlan.safeParse(JSON.parse(json));
        if (parsed.success && !parsed.data.tasks.some(task => task.skill)) return parsed.data;
      } catch {
        // nächster Kandidat
      }
    }
  }
  return null;
}

/** Warum `parsePlan` nichts fand — der Satz für die Rückfrage an den Koordinator. */
export function planError(text: string): string {
  const candidate = planCandidates(text)[0];
  if (!candidate) return "kein ```swarm-Block und kein Objekt mit `tasks`";
  try {
    const parsed = SwarmPlan.safeParse(JSON.parse(repairJson(candidate)));
    if (parsed.data?.tasks.some(task => task.skill)) return "Nur Menschen dürfen Skills vorgeben.";
    const issue = parsed.error?.issues[0];
    return issue ? `${issue.path.join(".") || "Plan"}: ${issue.message}` : "Plan nicht lesbar";
  } catch (error) {
    return `kein gültiges JSON (${error instanceof Error ? error.message : String(error)})`;
  }
}
