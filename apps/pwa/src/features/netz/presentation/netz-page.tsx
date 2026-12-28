/**
 * EPIC-P110 T110.8 (ADR-0154): Netz-Cockpit — Zustand des Netzwerks.
 * Zeigt Hosts, Dienste, SSD-Dateien und Alarme.
 */
import { useEffect, useState } from "preact/hooks";
import type { NetzStateReport, NetzStateHost, NetzAlarm, NetzDienst, NetzSSDDatei } from "@ancientvoid/contracts";

export function NetzPage() {
  const [state, setState] = useState<NetzStateReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch("/api/netz/state");
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json() as NetzStateReport;
        if (!cancelled) {
          setState(data);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : String(err));
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }
    load();
    const interval = setInterval(load, 30_000); // 30s Refresh
    return () => { cancelled = true; clearInterval(interval); };
  }, []);

  if (loading) return <div class="netz-page"><p>Lade Netz-Zustand…</p></div>;
  if (error) return <div class="netz-page"><p class="error">Fehler: {error}</p></div>;
  if (!state) return <div class="netz-page"><p>Keine Daten verfügbar.</p></div>;

  return (
    <div class="netz-page">
      <header class="netz-header">
        <h1>Netz-Cockpit</h1>
        <p class="netz-meta">
          Stand: {new Date(state.generatedAt).toLocaleString("de-DE")} · 
          {state.hosts.length} Host{state.hosts.length !== 1 ? "s" : ""}
        </p>
      </header>

      <section class="netz-hosts">
        <h2>Hosts</h2>
        {state.hosts.map((host) => (
          <article key={host.id} class="netz-host">
            <header>
              <h3>{host.label}</h3>
              <span class={`host-status host-status-${host.level}`}>{host.level}</span>
            </header>
            
            {host.dienste.length > 0 && (
              <div class="host-dienste">
                <h4>Dienste</h4>
                <ul>
                  {host.dienste.map((dienst) => (
                    <li key={dienst.id} class={`dienst dienst-${dienst.status}`}>
                      {dienst.name} {dienst.status === "failed" && "⚠"}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {host.ssdDateien.length > 0 && (
              <div class="host-ssd">
                <h4>SSD-Dateien (&gt;10 GB)</h4>
                <ul>
                  {host.ssdDateien.map((datei) => (
                    <li key={datei.pfad}>
                      {datei.pfad} · {(datei.groesseBytes / 1024 / 1024 / 1024).toFixed(1)} GB · 
                      {datei.lesungenProWoche} Lesezugriffe/Woche
                      {datei.degradationProzent !== null && (
                        <span class="degradation"> · {datei.degradationProzent.toFixed(0)}% langsamer</span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {host.alarms.length > 0 && (
              <div class="host-alarms">
                <h4>Alarme</h4>
                <ul>
                  {host.alarms.map((alarm) => (
                    <li key={`${alarm.kind}-${alarm.subject}`} class={`alarm alarm-${alarm.level}`}>
                      <strong>{alarm.kind}</strong>: {alarm.subject} (seit {new Date(alarm.since).toLocaleString("de-DE")})
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </article>
        ))}
      </section>

      {state.fehlendeQuellen.length > 0 && (
        <section class="netz-fehlende-quellen">
          <h2>Fehlende Quellen</h2>
          <ul>
            {state.fehlendeQuellen.map((quelle) => (
              <li key={quelle}>{quelle}</li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}