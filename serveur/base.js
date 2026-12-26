import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

export function ouvrirBase(dossier) {
  mkdirSync(dossier, { recursive: true });
  const db = new DatabaseSync(join(dossier, 'mots-fleches.db'));
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 3000;

    CREATE TABLE IF NOT EXISTS utilisateurs (
      id       INTEGER PRIMARY KEY,
      pseudo   TEXT NOT NULL,
      cle      TEXT NOT NULL UNIQUE,
      mdp      TEXT NOT NULL,
      cree_le  INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      jeton          TEXT PRIMARY KEY,
      utilisateur_id INTEGER NOT NULL REFERENCES utilisateurs(id) ON DELETE CASCADE,
      expire_le      INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS grilles (
      id          TEXT PRIMARY KEY,
      auteur_id   INTEGER NOT NULL REFERENCES utilisateurs(id) ON DELETE CASCADE,
      titre       TEXT NOT NULL,
      w           INTEGER NOT NULL,
      h           INTEGER NOT NULL,
      cases       TEXT NOT NULL,
      motif       TEXT NOT NULL,
      recherche   TEXT NOT NULL,
      modifie_le  INTEGER NOT NULL,
      publie_le   INTEGER
    );
    CREATE INDEX IF NOT EXISTS grilles_publiees ON grilles(publie_le DESC);
    CREATE INDEX IF NOT EXISTS grilles_auteur ON grilles(auteur_id);

    CREATE TABLE IF NOT EXISTS parties (
      utilisateur_id INTEGER NOT NULL REFERENCES utilisateurs(id) ON DELETE CASCADE,
      grille_id      TEXT NOT NULL REFERENCES grilles(id) ON DELETE CASCADE,
      reponses       TEXT NOT NULL,
      modifie_le     INTEGER NOT NULL,
      terminee_le    INTEGER,
      bonus          INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (utilisateur_id, grille_id)
    ) WITHOUT ROWID;
  `);
  // Bases créées avant l'arrivée des bonus.
  if (!db.prepare("SELECT 1 FROM pragma_table_info('parties') WHERE name = 'bonus'").get()) {
    db.exec('ALTER TABLE parties ADD COLUMN bonus INTEGER NOT NULL DEFAULT 0');
  }
  return db;
}
