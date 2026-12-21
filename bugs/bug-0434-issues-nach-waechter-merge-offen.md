---
id: BUG-0434
slug: issues-nach-waechter-merge-offen
status: done
severity: S3
area: ci
instance: dev
commit: "942efb7f9"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1572"
epic: ""
created: 2026-12-21
reporter: "Agent, 21.12.2026 (Nacharbeiten zu BUG-0429 und BUG-0433)"
---

# BUG-0434 — Nach einem Merge durch den automerge-Wächter bleibt die verknüpfte Issue offen

## Gesehen

Ein Fix-PR mit `Fixes #<nr>` im Text wird vom `automerge`-Workflow
gemerged, sobald alle Checks grün sind. GitHub führt die Issue als
Closing-Referenz des PR — und nach dem Merge steht sie weiter auf `OPEN`.
Im Zeitverlauf der Issue folgt auf den Merge kein `closed`-Ereignis.

Fünf von fünf Bot-Merges. Die letzten beiden: PR #1556 gemergt
06:59:59Z, Issue #1551 erst 07:07:27Z von Hand geschlossen; PR #1571
gemergt 11:15:41Z, Issue #1570 erst 11:18:23Z von Hand. PRs, die ein
Nutzerkonto merged, schließen ihre Issue in ein bis zwei Sekunden von selbst.

## Erwartet

[`docs/issues.md`](../docs/issues.md) („Abarbeiten und Schließen“): „GitHub
schließt die Issue erst mit Merge des PR.“ Das gilt auch für den Merge durch
den Wächter. Bleibt die Issue offen, läuft der Tracker hinter der Akte her
(Audit-Klasse c „Akte done, Issue offen“) und jemand muss von Hand schließen.

## Repro

Voraussetzung: PR nach `main` mit `Fixes #<nr>` im Text, Label `automerge`
(setzt der Wächter selbst), alle Check-Zeilen grün.

1. Merge durch den Wächter abwarten.
   `gh pr view <pr> --json mergedBy` → `app/github-actions`.
2. `gh pr view <pr> --json closingIssuesReferences` → führt die Issue.
3. `gh issue view <nr> --json state` → `OPEN`, auch nach Minuten.
   `gh api repos/securesight-ai/AncientVoid/issues/<nr>/timeline` → nach dem
   Merge kein `closed`.

**Ergebnis nach Schritt 3:** Issue offen. Beobachtet an #1551 (PR #1556)
und #1570 (PR #1571), beide danach von Hand geschlossen.

**Repro-Weg:** weder PWA noch `hubctl` — betrifft die GitHub-Automatik.
Gesehen über `gh` an PRs und Issue-Zeitverläufen.

**Häufigkeit:** immer — 5 von 5 Bot-Merges offen; 3 von 3 Nutzer-Merges
schließen selbst.

| Gemerged von | Fix-PR → Issue | Issue |
|---|---|---|
| `app/github-actions` | #1356 → #1322 | offen, 6 min später von Hand |
| `app/github-actions` | #1346 → #1344 | offen, 10 min später von Hand |
| `app/github-actions` | #1534 → #1533 | offen, 3 min später von Hand |
| `app/github-actions` | #1556 → #1551 | offen, 7 min später von Hand |
| `app/github-actions` | #1571 → #1570 | offen, 3 min später von Hand |
| Nutzerkonto | #1559 → #1558 | nach 2 s zu |
| Nutzerkonto | #1564 → #1562 | nach 1 s zu |
| Nutzerkonto | #1563 → #1561 | nach 2 s zu |

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | GitHub (`securesight-ai/AncientVoid`), Workflow `automerge` |
| Commit | `4de7fbe92` |
| Node-Version | — (kein Hub beteiligt) |
| Adapter | keiner beteiligt |
| Repro-Weg | `gh` (PR- und Issue-Daten) |

## Logs

```text
PR#1356 mergedAt=2026-12-16T20:29:41Z by=app/github-actions closing=[1322]   → #1322 OPEN bis 20:35:51Z (von Hand)
PR#1346 mergedAt=2026-12-16T20:25:27Z by=app/github-actions closing=[1344]   → #1344 OPEN bis 20:35:49Z (von Hand)
PR#1534 mergedAt=2026-12-21T00:55:35Z by=app/github-actions closing=[1533]   → #1533 OPEN bis 00:58:47Z (von Hand)
PR#1556 mergedAt=2026-12-21T06:59:59Z by=app/github-actions closing=[1551]   → #1551 OPEN bis 07:07:27Z (von Hand)
PR#1571 mergedAt=2026-12-21T11:15:41Z by=app/github-actions closing=[1570]   → #1570 OPEN bis 11:18:23Z (von Hand)

PR#1559 mergedAt=2026-12-21T07:48:55Z by=KaiFelixBennett  closing=[1558]     → #1558 CLOSED 07:48:57Z
PR#1564 mergedAt=2026-12-21T07:07:09Z by=KaiFelixBennett  closing=[1562]     → #1562 CLOSED 07:07:10Z
PR#1563 mergedAt=2026-12-21T08:26:46Z closing=[1561]                        → #1561 CLOSED 08:26:48Z
```

Bei #1571 stand `Fixes #1570` auf einer eigenen Zeile; bei #1556 in einer
Zeile mit weiterem Text. Beides hat nicht gegriffen — die Schreibweise des
Schlüsselworts ist es also nicht.

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Tracker-Audit | `scripts/issue-audit.mjs`, Klasse c „Akte done, Issue offen“ | meldet den Drift nachträglich, behebt nichts |
| Workflow | keine Prüfung der `permissions:` in `.github/workflows/automerge.yml` | nicht vorhanden |

**Ohne Fix rot sein müsste:** ein Check, der `automerge.yml` auf das
Schreibrecht `issues: write` prüft (nahe bei `scripts/ci-pipeline.test.mjs`),
und am lebenden System der nächste Bot-gemergte Fix-PR: seine Issue muss
nach dem Merge geschlossen sein. Den schreibt `bugfix`.

## Eingrenzung

- `.github/workflows/automerge.yml:20–23` —
  `permissions: contents: write, pull-requests: write, checks: read`.
  Kein `issues: write`.
- `.github/workflows/automerge.yml:74–77` — der Merge läuft über
  `secrets.GITHUB_TOKEN` durch `scripts/finish-gate.mjs merge`
  (`gh pr merge --auto --merge`, `scripts/finish-gate.mjs:77`).

**Naheliegende Erklärung, nicht verifiziert:** GitHub schließt eine
verknüpfte Issue als das Konto, das den PR merged. Dem Workflow-Token fehlt
das Schreibrecht auf Issues, also unterbleibt das Schließen ohne Meldung.
Dafür sprechen der Vergleich (Bot 0 von 5, Nutzer 3 von 3) und die
GitHub-Regel, dass jede nicht gelistete Berechtigung auf `none` steht.
Zum Zeitpunkt der Akte nicht belegt: ein Merge mit zusätzlichem
`issues: write` — genau das wäre der Nachweis.

**Fix-Richtung (für `bugfix`):** `issues: write` im Workflow — oder der
Wächter schließt die verknüpften Issues nach dem Merge selbst und meldet,
wenn das scheitert (Fail loud). `.github/**` braucht die Kreuzfreigabe
durch die andere Seite ([`AGENTS.md`](../AGENTS.md)).

**Workaround (bis zum Fix):** Issue nach dem Merge von Hand schließen, mit
Beleg-Kommentar (PR, Merge-Commit, Fix-Commit) — so bei allen fünf Fällen
geschehen.

**Behoben mit [PR #1578](https://github.com/securesight-ai/AncientVoid/pull/1578)**
(Fix-Commit `942efb7f9`, gemergt als `d95c941b`): `issues: write` am
Workflow. `scripts/ci-pipeline.test.mjs` hält das Recht fest (ohne Fix rot:
`expected undefined to be 'write'`); `docs/issues.md` nennt die Regel nun
ausdrücklich auch für den Wächter.

**Lebennachweis (21.12.2026):** #1578 selbst wurde noch von der alten
Workflow-Datei gemergt — der Wächter läuft als `workflow_run` in der Fassung
von `main` — und ließ #1572 beim Merge um 13:05:15Z offen: der Fehler ein
letztes Mal. Erster Merge mit dem neuen Recht war [PR #1579](https://github.com/securesight-ai/AncientVoid/pull/1579)
(dieser Nachzug, trug `Fixes #1572` erneut): vom Wächter gemergt 13:15:33Z,
#1572 geschlossen 13:15:35Z durch `github-actions[bot]`, Grund `COMPLETED`
— zwei Sekunden nach dem Merge, von selbst. Damit ist die Erklärung
bestätigt: Dem Wächter-Token fehlte das Schreibrecht auf Issues.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`) — [#1572](https://github.com/securesight-ai/AncientVoid/issues/1572)
- [x] `bugfix` — [PR #1578](https://github.com/securesight-ai/AncientVoid/pull/1578)
