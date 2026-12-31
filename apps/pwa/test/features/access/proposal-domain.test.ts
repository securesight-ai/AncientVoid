import { expect, it } from "vitest";
import { entryStateOf, isEntryStoredMessage } from "../../../src/features/access/application/use-access-entry.ts";
import { createProposalCardPort, createProposalDialog } from "../../../src/features/access/application/proposal-dialog.ts";
import { base64Url, entryWindowUrl } from "../../../src/features/access/domain/entry-window.ts";
import { factsOf, formAllowed, outcomeOf } from "../../../src/features/access/domain/proposal-outcome.ts";
import { ENTRY, ID, READY, record, stateWith } from "./proposal-fixture.ts";

/** EPIC-P124 T124.5: die reinen Teile eines Zugangsvorschlags — Fensteradresse, Zustand der Eingabe-Origin, Stand, Fakten und Häfen. */
it("die Adresse des Fensters: der Vorschlag im Fragment, base64url, ohne Zustand und ohne Sitzungen", () => {
  const url = new URL(entryWindowUrl(ENTRY, record()));
  expect(`${url.origin}${url.pathname}`).toBe(`${ENTRY}/`);
  const raw = url.hash.replace(/^#p=/, "");
  expect(raw).not.toMatch(/[+/=]/);
  const shown = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(raw.replace(/-/g, "+").replace(/_/g, "/")), (sign) => sign.charCodeAt(0))));
  expect(shown).toEqual({
    name: "github",
    secret: "GITHUB_TOKEN",
    target: "https://api.github.com",
    header: "authorization",
    template: "Bearer {secret}",
    check: "/repos",
    paths: ["/repos", "/user"],
    reason: "Issues und PRs <b>lesen</b>",
    origin: "hub",
  });
  expect(JSON.stringify(shown)).not.toMatch(/state|repeats|sessions|probe/);
  // Nicht nur ASCII: Umlaute und Gedankenstrich überleben die Kodierung.
  expect(new TextDecoder().decode(Uint8Array.from(atob(base64Url("ä — ok").replace(/-/g, "+").replace(/_/g, "/")), (sign) => sign.charCodeAt(0)))).toBe("ä — ok");
  expect(entryWindowUrl(ENTRY, null)).toBe(`${ENTRY}/`);
});

it("was der Vermittler über die Eingabe-Origin sagt — und dass nichts behauptet wird, solange er nicht antwortet", () => {
  expect(entryStateOf(null)).toEqual({ kind: "unknown" });
  expect(entryStateOf(stateWith("none"))).toEqual({ kind: "missing" });
  expect(entryStateOf(stateWith({ reachable: false, entry: { origin: ENTRY, ready: true } }))).toEqual({ kind: "missing" });
  expect(entryStateOf(stateWith({ entry: null }))).toEqual({ kind: "missing" });
  expect(entryStateOf(stateWith({ entry: { origin: ENTRY, ready: false } }))).toEqual({ kind: "silent", origin: ENTRY });
  expect(entryStateOf(READY)).toEqual({ kind: "ready", origin: ENTRY });
  // Die Worte der Eingabe-Seite selbst; alles andere von überallher ist keine Meldung.
  expect(isEntryStoredMessage({ source: "av-entry", type: "access.stored", name: "github" })).toBe(true);
  for (const data of [null, "text", { source: "av-entry" }, { type: "access.stored" }, { source: "other", type: "access.stored" }]) {
    expect(isEntryStoredMessage(data), JSON.stringify(data)).toBe(false);
  }
});

it("Stand, Formularfreigabe und die Fakten eines Vorschlags", () => {
  expect(outcomeOf(null)).toEqual({ kind: "none" });
  expect(outcomeOf(record())).toEqual({ kind: "open", repeats: 3 });
  expect(outcomeOf(record({ state: "stored", probe: { ok: true, detail: "HTTP 200" } }))).toEqual({ kind: "stored", probe: { ok: true, detail: "HTTP 200" } });
  expect(outcomeOf(record({ state: "stored", probe: { ok: null, detail: "--" } }))).toEqual({ kind: "stored", probe: { ok: false, detail: "--" } });
  expect(outcomeOf(record({ state: "rejected" }))).toEqual({ kind: "rejected" });
  const ready = entryStateOf(READY);
  // Ablage: die Regel gibt es — das Formular würde den Namen nur ablehnen.
  expect(formAllowed(outcomeOf(record()), ready)).toBe(true);
  expect(formAllowed(outcomeOf(record({ state: "rejected" })), ready)).toBe(true);
  expect(formAllowed(outcomeOf(record({ state: "stored" })), ready)).toBe(false);
  expect(formAllowed(outcomeOf(record()), entryStateOf(stateWith("none")))).toBe(false);
  expect(factsOf(record())).toEqual({ name: "github", target: "https://api.github.com", paths: ["/repos", "/user"], header: "authorization: Bearer {secret}", reason: "Issues und PRs <b>lesen</b>" });
});

it("der Dialog-Port sagt jedem Zuhörer den Stand und nur solange es zuhört; der Karten-Port öffnet und lehnt", async () => {
  const dialog = createProposalDialog();
  const seen: (AccessProposalTarget | null)[] = [];
  const off = dialog.subscribe((target) => void seen.push(target));
  dialog.open({ proposalId: ID });
  off();
  dialog.open({ blank: true });
  dialog.close();
  expect(seen).toEqual([null, { proposalId: ID }]);
  const rejected: string[] = [];
  const api = { rejectProposal: async (id: string) => void rejected.push(id) };
  expect(await createProposalCardPort(dialog, api).reject(ID)).toBe(true);
  expect(await createProposalCardPort(dialog, { rejectProposal: async () => { throw new Error("404"); } }).reject(ID)).toBe(false);
  expect(rejected).toEqual([ID]);
  const opened: (AccessProposalTarget | null)[] = [];
  dialog.subscribe((target) => void opened.push(target));
  createProposalCardPort(dialog, api).open(ID);
  expect(opened.at(-1)).toEqual({ proposalId: ID });
});

it("EPIC-P124: über ein zweites Netz geöffnet gilt das Formular dieses Netzes", () => {
  const state = { broker: { reachable: true, entry: { hubOrigin: "https://a.ts.net", origin: "https://a.ts.net:8444", ready: true, also: [{ origin: "https://a.nb.example:8444", hubOrigin: "https://a.nb.example:7443", ready: true }] } } } as unknown as Parameters<typeof entryStateOf>[0];
  expect(entryStateOf(state, "https://a.nb.example:7443")).toEqual({ kind: "ready", origin: "https://a.nb.example:8444" });
  expect(entryStateOf(state, "https://a.ts.net")).toEqual({ kind: "ready", origin: "https://a.ts.net:8444" });
  expect(entryStateOf(state, "https://a.nb.example:8443").kind).toBe("unmatched");
});
