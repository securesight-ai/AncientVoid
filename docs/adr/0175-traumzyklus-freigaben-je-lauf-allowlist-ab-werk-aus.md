# ADR-0175 — Traumzyklus: Freigaben je Lauf, geschlossene Fix-Menge, Allowlist ab Werk aus

Status: vorgeschlagen (EPIC-P110 T110.11–T110.13, 28.12.2026) · Bezug: [EPIC-P110](../../epics/EPIC-P110-netz-cockpit-traumzyklus.md) §3.4, [ADR-0007](0007-approval-service-contract.md), [ADR-0173](0173-abzug-der-hosts-eine-sonde-feste-reihen-kein-eingang.md).

## Kontext

Der Traumzyklus soll nachts prüfen, Triviales selbst beheben und für alles andere eine Freigabe vorlegen. Freigaben tragen eine Session-Kennung; ein Nachtlauf hat keine Session.

## Entscheidung

- **Kennung je Lauf.** Ein Lauf legt seine Freigaben unter `traum-<Datum>` an, wie `scan` unter `pentest`. Es entsteht keine Agenten-Session, die Freigabelogik bleibt unverändert. Aktion und Operationsart heißen `netz.fix`.
- **Geschlossene Menge von Fixes.** Mit Freigabe: Datei neu schreiben, Benutzer-Unit neu starten, alte Sicherungskopie oder leeres Archiv löschen (Klasse `destructive`, also Passkey). Allowlist: Journal kürzen, alte Arbeitsordner `agent-*` und `*-wt` direkt unter `/tmp`. Alles andere bleibt ein Befund im Bericht: eine Freigabe, deren Ja nichts täte, wird nicht gestellt. Damit weicht der Lauf von AC-P110-5 ab, das für jeden Fund eine Freigabe verlangt.
- **Nur der eigene Host.** Fixes laufen dort, wo der Hub läuft.
- **Allowlist ab Werk aus** (`netz.traum.autofix`). Sie löscht Dateien; wer das will, schaltet es ein.
- **Jedes löschende Skript prüft selbst** unmittelbar vor der Tat: unverändert seit dem Prüflauf, nicht in Benutzung, kein Git-Repo darin. Vor dem Löschen eines Ordners steht sein Inhalt im Protokoll.
- **Protokoll** in `netz_traum_lauf` und `netz_traum_aktion` (Migration 52), lesbar unter `GET /api/netz/traeume`. Nicht im EventStore: ein Lauf betrifft keine Session.
- **Takt:** Der Netz-Teil prüft alle 15 Minuten, ob ab der eingestellten Stunde (Vorgabe 4) für den Tag noch kein Lauf steht. Die Automationen starten Befehle in Projekten, nicht Abläufe des Hubs.
- **Notiz:** `netz.traum.berichtOrdner` bekommt `<Datum>.md`. Der Hub committet nicht.

## Konsequenzen

Höchstens zehn neue Freigaben je Lauf; eine offene wird nicht doppelt gestellt, nach einem Nein ruht das Vorhaben eine Woche. Push bei `crit` (AC-P110-13) ist noch nicht gebaut.
