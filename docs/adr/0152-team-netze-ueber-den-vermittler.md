# ADR-0152 — Team-Netze: NetBird-Bereitstellung nur über eine enge Vermittler-Regel

Status: vorgeschlagen (Nutzerauftrag 13.12.2026; Abnahme in EPIC-P111 T111.5) · Bezug: [EPIC-P111](../../epics/EPIC-P111-swarm-teams-ueber-privates-vpn.md), ADR-0118, ADR-0119, ADR-0139 (Vermittler), ADR-0150, ADR-0151, PRD §8.5.

## Kontext

Der Nutzer will Team-Verbindungen zu anderen Hubs (z. B. eines Partners) aus der PWA heraus anlegen und wieder abbauen, mehrere parallel, jede mit eigenen Regeln, neben seinem eigenen Netz, in dem alle eigenen Geräte alles dürfen (auch SSH). Das Netz ist ein selbst betriebenes NetBird.

Dafür muss jemand in NetBird Gruppen, Policies und Beitrittsschlüssel anlegen. Ein NetBird-API-Token, der das kann, kann in der Praxis auch die Gruppe der eigenen Geräte ändern, einen fremden Peer dort hineinsetzen oder die Default-Policy zurückholen. Mit ihm ließe sich das ganze eigene Netz öffnen.

Der Vermittler (ADR-0139) hält Zugangsdaten so, dass Hub und Agents sie nutzen, aber nicht lesen können. Seine HTTP-Regeln kennen aber nur Pfadanfänge: keine Methoden, keine Inhaltsprüfung. Eine `http`-Regel auf `/api/groups` und `/api/policies` würde den Token faktisch an jeden Prozess mit Zugriff auf den Vermittler-Port weitergeben.

## Entscheidung

1. **Eigene Regelart `netbird-team`** im Vermittler, getrennt von `http`. Sie reicht keine Pfade durch, sondern nimmt fünf Operationen an und übersetzt sie selbst in NetBird-Aufrufe:
   `team.create`, `team.invite`, `team.addHub`, `team.status`, `team.delete` (Form und Grenzen: EPIC-P111 §3.3).
2. **Namensbindung:** Jede Operation betrifft nur Objekte mit dem Präfix `av-team-` und einem Kurznamen aus `[a-z0-9-]{3,24}`. Der Vermittler liest vor jedem Ändern den Ist-Zustand und lehnt ab, wenn das Zielobjekt kein Präfix trägt oder die Policy eine andere Form hätte als: TCP, genau der konfigurierte Team-Port, Quelle = Ziel = diese eine Gruppe.
3. **Beitrittsschlüssel** sind einmal nutzbar, laufen nach höchstens einer Stunde ab und haben genau die Auto-Gruppe `av-team-<kurz>`. Der Vermittler gibt den Schlüsselwert nur in der Antwort auf `team.invite` heraus. Er schreibt ihn in kein Log, und der Hub speichert nur einen Hash.
4. **Fester eigener Hub:** Die Regel nennt den eigenen Hub-Peer fest. `team.addHub` kann nur diesen einen Peer einer Team-Gruppe hinzufügen.
5. **Löschen** entfernt Policy, Gruppe, offene Schlüssel der Gruppe und Peers, die **ausschließlich** in dieser Gruppe sind. Peers in weiteren Gruppen (z. B. der eigene Hub) werden nur aus der Gruppe genommen.
6. **Hub-Seite:** Netz-Operationen sind Policy-Aktionen `team.net.*`. Ein Agent darf sie nur mit Freigabe (`approve`), ein Mensch direkt (`allow`). Jede Operation wird ein Event (Team, Operation, Ergebnis; nie Schlüssel oder Token).
7. **Fehlt die Regel,** bleibt alles andere funktionsfähig, und die PWA zeigt „Partner neu einladen“ ausgegraut mit Begründung.
8. Die **eigenen Geräte** und ihre Allow-All-Policy pflegt nur der Mensch im NetBird-Dashboard. Der Vermittler kann sie weder lesen noch ändern.

## Verworfene Wege

- **`http`-Regel mit Pfad-Allowlist:** kein Methoden- und Inhaltsfilter, das wäre faktisch ein Admin-Token (siehe Kontext).
- **Token im Hub-Store:** Ein kompromittierter Agent mit Hub-Rechten hätte den Token. Das widerspricht ADR-0139.
- **Nur von Hand im Dashboard:** sicher, erfüllt aber den Auftrag „automatisch und skalierbar“ nicht. Bleibt als Rückweg, wenn die Regel fehlt (EPIC-P111 T111.4 nutzt ihn für den ersten Beleg).
- **Ein Team-Netz für alle Partner:** einfacher, aber Partner erreichten sich gegenseitig, und das verletzt „mehrere Verbindungen parallel, jede mit eigenen Regeln“.

## Konsequenzen

- Der Vermittler wächst um eine fachliche Regelart. Ihre Prüfung ist eine reine Funktion mit Tabellentest gegen einen Fake-NetBird, ohne echten Server im Test.
- Ein kompromittierter Hub kann über den Vermittler Team-Netze anlegen oder löschen, also Verfügbarkeit stören, aber nicht ins eigene Netz gelangen und keinen Peer außerhalb `av-team-*` berühren.
- Die NetBird-Rolle des Dienstnutzers ist zweitrangig, denn die Grenze liegt im Vermittler. Die kleinste ausreichende Rolle wird trotzdem gewählt und in T111.5 belegt.
- Ändert NetBird seine API, ist nur die Übersetzung im Vermittler betroffen, nicht Hub oder PWA.
- Der Vermittler muss die Admin-API erreichen, die von außen gesperrt ist. Den Weg dorthin (nur LAN) regelt das Infra-Repo (EPIC-P111 Gate V10).
