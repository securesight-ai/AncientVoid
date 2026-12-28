-- EPIC-P106 T106.2 (Riegel 5): DB-Schema-Snapshot — Wächter-Datei, ändert nur ein Mensch (CODEOWNERS).
-- Stand: main 1088bbeb. Was der Snapshot-Test (apps/hub/test/db-schema.test.ts) erwartet.
-- Eine Anweisung je Objekt aus sqlite_master, nach Typ und Name sortiert; Whitespaces zusammengefasst,
-- damit ein Umformatieren in einer Migration nicht zählt. Geändert wird er nie, um einen Test grün zu bekommen:
-- Ein neuer Stand ist eine Schema-Änderung, die der PR benennt.

CREATE INDEX idx_approvals_session ON approvals(session_id);
CREATE INDEX idx_approvals_status ON approvals(status);
CREATE INDEX idx_checkout_tenants_session ON checkout_tenants (session_id);
CREATE INDEX idx_operations_state ON operations(state);
CREATE INDEX idx_sessions_adapter ON sessions(adapter);
CREATE INDEX idx_sessions_status ON sessions(status);
CREATE INDEX idx_sessions_updated_at ON sessions(updated_at);
CREATE INDEX session_queue_order ON session_queue (session_id, position, created_at);
CREATE INDEX session_queue_session ON session_queue (session_id, created_at);
CREATE INDEX session_stat_facts_dims ON session_stat_facts (project, host_id, harness, created_at);
CREATE INDEX session_stat_facts_group ON session_stat_facts (adapter, model);
CREATE INDEX transcript_lines_session ON transcript_lines (session_id, seq);
CREATE INDEX turn_metrics_adapter ON turn_metrics (adapter, model, ended_at);
CREATE INDEX workspace_operations_session ON workspace_operations (session_id, created_at);
CREATE TABLE _migrations (id INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL);
CREATE TABLE access_items ( kind TEXT NOT NULL, path TEXT NOT NULL, name TEXT NOT NULL, mode TEXT NOT NULL, warnings TEXT NOT NULL, first_seen TEXT NOT NULL, present INTEGER NOT NULL, PRIMARY KEY (kind, path, name) );
CREATE TABLE access_proposals ( id TEXT PRIMARY KEY, name TEXT NOT NULL, target TEXT NOT NULL, state TEXT NOT NULL, updated_at TEXT NOT NULL, record TEXT NOT NULL, UNIQUE (name, target) );
CREATE TABLE access_scans ( id INTEGER PRIMARY KEY CHECK (id = 1), baseline_at TEXT NOT NULL, last_run_at TEXT NOT NULL, complete INTEGER NOT NULL, unreadable INTEGER NOT NULL );
CREATE TABLE approvals ( id TEXT PRIMARY KEY, session_id TEXT NOT NULL, class TEXT NOT NULL, action TEXT NOT NULL, summary TEXT NOT NULL, created_at TEXT NOT NULL, timeout_at TEXT NOT NULL, status TEXT NOT NULL, reason_required INTEGER NOT NULL DEFAULT 0, reason TEXT, decided_at TEXT, decided_by_label TEXT, signature TEXT , payload_hash TEXT, assessment TEXT);
CREATE TABLE attachments ( id TEXT PRIMARY KEY, name TEXT NOT NULL, mime_type TEXT NOT NULL, bytes INTEGER NOT NULL, kind TEXT NOT NULL, created_at TEXT NOT NULL, extraction TEXT NOT NULL , origin TEXT, session_id TEXT, source_path TEXT);
CREATE TABLE checkout_leases ( checkout_id TEXT PRIMARY KEY, session_id TEXT NOT NULL, generation INTEGER NOT NULL, acquired_at TEXT NOT NULL );
CREATE TABLE checkout_tenants ( checkout_id TEXT NOT NULL, session_id TEXT NOT NULL, acquired_at TEXT NOT NULL, PRIMARY KEY (checkout_id, session_id) );
CREATE TABLE config ( key TEXT PRIMARY KEY, value TEXT NOT NULL );
CREATE TABLE desktop_actions ( id TEXT PRIMARY KEY, companion TEXT NOT NULL, created_at TEXT NOT NULL, state TEXT NOT NULL, text TEXT );
CREATE TABLE device_tokens ( token_hash TEXT PRIMARY KEY, label TEXT NOT NULL, created_at TEXT NOT NULL, last_used_at TEXT , capabilities TEXT);
CREATE TABLE drafts ( session_id TEXT PRIMARY KEY, text TEXT NOT NULL, attachment_ids TEXT NOT NULL, revision INTEGER NOT NULL, updated_at TEXT NOT NULL, device TEXT );
CREATE TABLE fleet_invites ( code_hash TEXT PRIMARY KEY, created_at TEXT NOT NULL, expires_at TEXT NOT NULL, used_at TEXT, used_by TEXT );
CREATE TABLE fleet_peers ( host_id TEXT PRIMARY KEY, url TEXT NOT NULL, token TEXT NOT NULL, protocol_version INTEGER NOT NULL, paired_at TEXT NOT NULL );
CREATE TABLE gate_wait_facts ( session_id TEXT NOT NULL, gate_id TEXT NOT NULL, tool_name TEXT, wait_ms INTEGER, status TEXT NOT NULL, PRIMARY KEY (session_id, gate_id) );
CREATE TABLE media_jobs ( id TEXT PRIMARY KEY, created_at TEXT NOT NULL, state TEXT NOT NULL );
CREATE TABLE netz_abzug ( host TEXT NOT NULL, modus TEXT NOT NULL, ts INTEGER NOT NULL, interval_sec INTEGER NOT NULL, abzug TEXT NOT NULL, PRIMARY KEY (host, modus) );
CREATE TABLE netz_ausfall ( host TEXT PRIMARY KEY, ts INTEGER NOT NULL, fehler TEXT NOT NULL );
CREATE TABLE netz_dienst ( host TEXT NOT NULL, id TEXT NOT NULL, art TEXT NOT NULL, name TEXT NOT NULL, status TEXT NOT NULL, seit_ms INTEGER, ram_bytes INTEGER, cpu_percent REAL, exit_code INTEGER, beendet_ms INTEGER, cpu_ns INTEGER, cpu_ts INTEGER, PRIMARY KEY (host, id) );
CREATE TABLE netz_gemeldet ( key TEXT PRIMARY KEY, host TEXT NOT NULL, ts INTEGER NOT NULL );
CREATE TABLE netz_host ( host TEXT PRIMARY KEY, erst INTEGER NOT NULL );
CREATE TABLE netz_leserate ( host TEXT NOT NULL, pfad TEXT NOT NULL, ts INTEGER NOT NULL, mtime_ms INTEGER, bytes INTEGER, mount TEXT, bytes_pro_sek INTEGER NOT NULL, PRIMARY KEY (host, pfad, ts) );
CREATE TABLE netz_raid_fehler ( host TEXT NOT NULL, name TEXT NOT NULL, ebene TEXT, aktive INTEGER, mitglieder INTEGER, seit_ms INTEGER NOT NULL, PRIMARY KEY (host, name) );
CREATE TABLE netz_socket ( host TEXT NOT NULL, protokoll TEXT NOT NULL, adresse TEXT NOT NULL, port INTEGER NOT NULL, welt INTEGER NOT NULL, prozess TEXT, pid INTEGER, PRIMARY KEY (host, protokoll, adresse, port) );
CREATE TABLE netz_soll_abweichung ( host TEXT NOT NULL, dienst TEXT NOT NULL, seit_ms INTEGER NOT NULL, PRIMARY KEY (host, dienst) );
CREATE TABLE netz_stempel ( host TEXT NOT NULL, kennung TEXT NOT NULL, zeit_ms INTEGER, bytes INTEGER, inhalt TEXT, fehler TEXT, PRIMARY KEY (host, kennung) );
CREATE TABLE netz_traum_aktion ( id TEXT PRIMARY KEY, datum TEXT NOT NULL, ts INTEGER NOT NULL, art TEXT NOT NULL, ziel TEXT NOT NULL, ausloeser TEXT NOT NULL, zustand TEXT NOT NULL, ausgabe TEXT NOT NULL );
CREATE TABLE netz_traum_lauf ( datum TEXT PRIMARY KEY, ts INTEGER NOT NULL, befunde INTEGER NOT NULL );
CREATE TABLE notifications ( id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT NOT NULL, level TEXT NOT NULL, title TEXT NOT NULL, detail TEXT, kind TEXT NOT NULL, created_at TEXT NOT NULL , action TEXT, message_key TEXT, params TEXT);
CREATE TABLE operations ( id TEXT PRIMARY KEY, session_id TEXT NOT NULL, kind TEXT NOT NULL, payload TEXT NOT NULL, payload_hash TEXT NOT NULL, revision INTEGER NOT NULL, actor TEXT, state TEXT NOT NULL, outcome TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL , response TEXT);
CREATE TABLE push_subscriptions ( id INTEGER PRIMARY KEY AUTOINCREMENT, endpoint TEXT NOT NULL UNIQUE, p256dh TEXT NOT NULL, auth TEXT NOT NULL, device TEXT, created_at TEXT NOT NULL, quiet TEXT, done INTEGER NOT NULL DEFAULT 0, last_ok_at TEXT, last_error TEXT, last_error_at TEXT, gone INTEGER NOT NULL DEFAULT 0, last_notification_id INTEGER NOT NULL DEFAULT 0 , locale TEXT);
CREATE TABLE recovery_facts ( session_id TEXT NOT NULL, interrupted_at TEXT NOT NULL, recovered_at TEXT, recovery_ms INTEGER, PRIMARY KEY (session_id, interrupted_at) );
CREATE TABLE session_done ( session_id TEXT PRIMARY KEY, done_at TEXT NOT NULL, actor TEXT );
CREATE TABLE session_efforts ( session_id TEXT PRIMARY KEY, effort TEXT NOT NULL );
CREATE TABLE session_inputs ( session_id TEXT NOT NULL, input_id TEXT NOT NULL, applied_at TEXT NOT NULL, content_hash TEXT, state TEXT NOT NULL DEFAULT 'accepted', PRIMARY KEY (session_id, input_id) );
CREATE TABLE session_queue ( id TEXT PRIMARY KEY, session_id TEXT NOT NULL, text TEXT NOT NULL, attachments TEXT, actor TEXT, created_at TEXT NOT NULL , position INTEGER NOT NULL DEFAULT 0);
CREATE TABLE session_stat_facts ( session_id TEXT PRIMARY KEY, adapter TEXT NOT NULL, model TEXT, wall_ms INTEGER, active_ms INTEGER NOT NULL, turns INTEGER NOT NULL, open_turn INTEGER NOT NULL, end_reason TEXT, basis_last_seq INTEGER NOT NULL, updated_at TEXT NOT NULL , project TEXT NOT NULL DEFAULT '', host_id TEXT NOT NULL DEFAULT '', harness TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT '');
CREATE TABLE sessions ( id TEXT PRIMARY KEY, adapter TEXT NOT NULL, project TEXT NOT NULL, worktree_sha TEXT, model TEXT, status TEXT NOT NULL, created_at TEXT NOT NULL, budget_usd REAL, adapter_version TEXT NOT NULL, last_seq INTEGER NOT NULL DEFAULT 0 , cost_usd REAL NOT NULL DEFAULT 0, updated_at TEXT NOT NULL DEFAULT '', tokens_est INTEGER NOT NULL DEFAULT 0, park_reason TEXT, control_mode TEXT NOT NULL DEFAULT 'managed', harness TEXT NOT NULL DEFAULT 'cli', host_id TEXT NOT NULL DEFAULT 'local', native_session_id TEXT, resume_version INTEGER NOT NULL DEFAULT 1, log_offset INTEGER, parent_session_id TEXT, observed_at TEXT, fork INTEGER NOT NULL DEFAULT 0, input_revision INTEGER NOT NULL DEFAULT 0, writer_client TEXT, writer_lease_until TEXT, archived INTEGER NOT NULL DEFAULT 0, title TEXT, metric_counters TEXT NOT NULL DEFAULT '{}', last_activity TEXT, pinned INTEGER NOT NULL DEFAULT 0, permission_mode TEXT, title_source TEXT NOT NULL DEFAULT 'auto', persistent_worker INTEGER NOT NULL DEFAULT 0, workspace_mode TEXT, workspace_baseline TEXT, auto_resume_on_limit INTEGER NOT NULL DEFAULT 0, origin_intent TEXT, focus TEXT, handover_from TEXT);
CREATE TABLE team_stat_facts ( team_id TEXT PRIMARY KEY, tasks INTEGER NOT NULL, open_tasks INTEGER NOT NULL, unknown_tasks INTEGER NOT NULL, done_tasks INTEGER NOT NULL, failed_tasks INTEGER NOT NULL, tasks_with_dispatches INTEGER NOT NULL, retry_tasks INTEGER NOT NULL, dispatches INTEGER NOT NULL, stale_dispatches INTEGER NOT NULL, basis_updated_at TEXT NOT NULL, updated_at TEXT NOT NULL , project TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT '');
CREATE TABLE tool_stat_facts ( session_id TEXT NOT NULL, tool TEXT NOT NULL, calls INTEGER NOT NULL, failed INTEGER NOT NULL, ok INTEGER NOT NULL, error_status_unknown INTEGER NOT NULL, unanswered INTEGER NOT NULL, PRIMARY KEY (session_id, tool) );
CREATE TABLE transcript_lines ( id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT NOT NULL, seq INTEGER NOT NULL, ts TEXT NOT NULL, role TEXT NOT NULL, text TEXT NOT NULL );
CREATE TABLE transcript_state ( session_id TEXT PRIMARY KEY, byte_offset INTEGER NOT NULL, size INTEGER NOT NULL, mtime_ms REAL NOT NULL, events INTEGER NOT NULL DEFAULT 0, indexed_at TEXT NOT NULL );
CREATE TABLE trusted_projects ( project TEXT PRIMARY KEY, trusted_by TEXT, trusted_at TEXT NOT NULL );
CREATE TABLE turn_metrics ( session_id TEXT NOT NULL, turn INTEGER NOT NULL, adapter TEXT NOT NULL, model TEXT, started_at TEXT NOT NULL, ended_at TEXT NOT NULL, duration_ms INTEGER NOT NULL, tokens REAL, tokens_source TEXT, cost_usd REAL, events INTEGER NOT NULL, tool_calls INTEGER NOT NULL, outcome TEXT NOT NULL, model_source TEXT, bytes INTEGER, PRIMARY KEY (session_id, turn) );
CREATE TABLE webauthn_challenges ( device_label TEXT PRIMARY KEY, challenge TEXT NOT NULL, purpose TEXT NOT NULL, created_at TEXT NOT NULL );
CREATE TABLE "webauthn_credentials" (device_label TEXT NOT NULL, rp_id TEXT NOT NULL, credential_id TEXT NOT NULL, public_key TEXT NOT NULL, counter INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, PRIMARY KEY (device_label, rp_id));
CREATE TABLE workspace_manifest_approvals ( project TEXT NOT NULL, manifest_hash TEXT NOT NULL, base_sha TEXT NOT NULL, approved_by TEXT NOT NULL, approved_at TEXT NOT NULL, PRIMARY KEY (project, manifest_hash) );
CREATE TABLE workspace_operations ( id TEXT PRIMARY KEY, session_id TEXT NOT NULL, kind TEXT NOT NULL, state TEXT NOT NULL, manifest_hash TEXT NOT NULL, step TEXT, actor TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL );
CREATE TABLE workspace_services ( session_id TEXT NOT NULL, service_id TEXT NOT NULL, pid INTEGER NOT NULL, argv TEXT NOT NULL, port INTEGER, readiness_path TEXT, state TEXT NOT NULL, started_at TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY (session_id, service_id) );
