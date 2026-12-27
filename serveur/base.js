import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { SCHEMA } from './schema.js';

export function ouvrirBase(dossier) {
  mkdirSync(dossier, { recursive: true });
  const db = new DatabaseSync(join(dossier, 'mots-fleches.db'));
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 3000;
  `);
  db.exec(SCHEMA);
  // Bases créées avant l'arrivée des bonus.
  if (!db.prepare("SELECT 1 FROM pragma_table_info('parties') WHERE name = 'bonus'").get()) {
    db.exec('ALTER TABLE parties ADD COLUMN bonus INTEGER NOT NULL DEFAULT 0');
  }
  return db;
}
