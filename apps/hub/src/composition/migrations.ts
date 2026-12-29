import { accessMigrations } from "../features/access/infrastructure/migrations.ts";
import { approvalsMigrations } from "../features/approvals/infrastructure/migrations.ts";
import { attachmentsMigrations } from "../features/attachments/infrastructure/migrations.ts";
import { chatMigrations } from "../features/chat/infrastructure/migrations.ts";
import { desktopMigrations } from "../features/desktop/infrastructure/migrations.ts";
import { diagnosticsMigrations } from "../features/diagnostics/infrastructure/migrations.ts";
import { fleetMigrations } from "../features/fleet/infrastructure/migrations.ts";
import { identityMigrations } from "../features/identity/infrastructure/migrations.ts";
import { mediaMigrations } from "../features/media/infrastructure/migrations.ts";
import { netzMigrations } from "../features/netz/infrastructure/migrations.ts";
import { notificationsMigrations } from "../features/notifications/infrastructure/migrations.ts";
import { pushMigrations } from "../features/push/infrastructure/migrations.ts";
import { searchMigrations } from "../features/search/infrastructure/migrations.ts";
import { sessionsMigrations } from "../features/sessions/infrastructure/migrations.ts";
import { statisticsMigrations } from "../features/statistics/infrastructure/migrations.ts";
import { workspaceMigrations } from "../features/workspace/infrastructure/migrations.ts";

export interface Migration {
  id: number;
  name: string;
  sql: string;
}

/**
 * EPIC-P106 T106.65 — alle Migrationen des Hubs in Id-Reihenfolge. Jedes Feature besitzt die seiner
 * Tabellen; die Ids sind global und gehören zur Tabelle `_migrations` bestehender Datenbanken — sie
 * werden nie umnummeriert, auch wenn eine Migration das Feature wechselt.
 */
function assemble(parts: ReadonlyArray<readonly Migration[]>): Migration[] {
  const all = parts.flat().sort((a, b) => a.id - b.id);
  all.forEach((m, i) => {
    if (m.id !== i + 1) throw new Error(`Migrations-Ids müssen lückenlos bei 1 beginnen: erwartet ${i + 1}, gefunden ${m.id} (${m.name})`);
  });
  return all;
}

export const MIGRATIONS: Migration[] = assemble([
  accessMigrations,
  approvalsMigrations,
  attachmentsMigrations,
  desktopMigrations,
  diagnosticsMigrations,
  fleetMigrations,
  identityMigrations,
  mediaMigrations,
  netzMigrations,
  notificationsMigrations,
  pushMigrations,
  searchMigrations,
  sessionsMigrations,
  statisticsMigrations,
  workspaceMigrations,
  chatMigrations,
]);
