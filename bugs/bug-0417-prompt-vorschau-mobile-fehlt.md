---
id: BUG-0417
slug: prompt-vorschau-mobile-fehlt
status: done
severity: S2
area: pwa
instance: ci
commit: "ef28a42ec"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1385"
epic: "EPIC-P68"
created: 2026-12-17
reporter: "GitHub Actions"
---

# BUG-0417 — Mobile Vorschau fehlt beim Wechsel auf opencode

## Gesehen

Der [Nightly auf main](https://github.com/securesight-ai/AncientVoid/actions/runs/49929432437/job/153888879730)
scheiterte auf Shard 2 beim Verbessern eines Prompts mit belegtem lokalem Modell.
Vier weitere Fälle der Spec wurden übersprungen.

## Erwartet

Die Vorschau nennt den Adapter und erklärt den Wechsel (AC-P68-2).

## Repro

Auf ef28a42ec mit dem Setup des Jobs die PWA bauen und
`npm run test:e2e -- e2e/specs/prompt-enhance-skills.spec.ts:75 --project=mobile`
ausführen. Im Nightly auf ef28a42ec belegt. Am 17.12. auf acacf772 lokal
einzeln bestanden (2,9 s). Die Ursache bleibt offen.

## Umgebung

GitHub Actions, Projekt mobile, Lauf 49929432437, Versuch 1.

## Logs

2026-12-16T23:40:08.683Z nach Klick auf „Verbessern“ fehlt `.enhance-preview`
nach 10 s vollständig (`element(s) not found`, erwartet „über opencode“).

## Tests

Bestehenden Fall in `prompt-enhance-skills.spec.ts:75` isoliert und nach
dem vorherigen Fall ausführen. Die Prüfung des Wechselgrunds beibehalten.

## Ursache und Fix

Beide Traces des [Lauf-Tickets #1270](https://github.com/securesight-ai/AncientVoid/issues/1270)
zeigen denselben POST mit leerem `project`. Der Hub antwortet mit HTTP 400
(`too_small` für `project`). Auch der lokale Modellfall scheitert im Retry.

`use-projects.ts:40–52` leert das Projekt bis zur Antwort von `/api/projects`.
`ComposerActions.tsx:85` erlaubte währenddessen den Klick und
`useEnhance.ts:28` prüfte nur den Prompt. Beide prüfen jetzt auch den Projektpfad.
Andere Eingaben bleiben während des Ladens verfügbar.

## Nachweis

`npm run test:e2e -- e2e/specs/prompt-enhance-skills.spec.ts --project=mobile -g BUG-0417`
hält die Projektantwort zurück. Vor dem Fix war die Taste aktiv (rot).
Danach bleibt sie bis zur Antwort deaktiviert und die Vorschau erscheint nach
dem Klick. Die komplette Spec bestand mit sieben Fällen. Die Nightly-Abnahme
bleibt separat in T112.122 offen.
