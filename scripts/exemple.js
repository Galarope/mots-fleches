// npm run exemple                 publie la grille d'exemple
// npm run exemple supprimer       la retire (avec son compte « Exemple »)
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { ouvrirBase } from '../serveur/base.js';
import { hacher } from '../serveur/comptes.js';
import { motif } from '../public/js/grille.js';
import { grilleExemple } from './donnees-exemple.js';

const db = ouvrirBase(process.env.DOSSIER_DONNEES || fileURLToPath(new URL('../donnees', import.meta.url)));
db.prepare("DELETE FROM grilles WHERE id = 'exemple'").run();
if (process.argv.some((a) => /^(--)?supprimer$/.test(a))) {
  db.prepare("DELETE FROM utilisateurs WHERE cle = 'exemple' AND id NOT IN (SELECT auteur_id FROM grilles)").run();
  console.log('Grille d’exemple supprimée.');
} else {
  // Mot de passe aléatoire jamais affiché : personne ne se connecte avec ce compte.
  db.prepare("INSERT INTO utilisateurs (pseudo, cle, mdp, cree_le) VALUES ('Exemple', 'exemple', ?, ?) ON CONFLICT DO NOTHING")
    .run(await hacher(randomBytes(32).toString('hex')), Date.now());
  const { id } = db.prepare("SELECT id FROM utilisateurs WHERE cle = 'exemple'").get();
  const g = grilleExemple();
  db.prepare("INSERT INTO grilles VALUES ('exemple', ?, ?, ?, ?, ?, ?, 'grille d’exemple exemple', ?, ?)")
    .run(id, g.titre, g.w, g.h, JSON.stringify(g.cases), motif(g), Date.now(), Date.now());
  console.log('Grille d’exemple publiée : /grille/exemple');
}
db.close();
