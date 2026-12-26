// npm run grilles                  liste toutes les grilles
// npm run grilles retirer <id>     repasse une grille en brouillon (réversible par son auteur)
// npm run grilles supprimer <id>   supprime définitivement, après confirmation
// <id> peut aussi être le lien complet de la grille.
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { ouvrirBase } from '../serveur/base.js';

const [action = 'liste', lien = ''] = process.argv.slice(2);
const id = lien.split(/[?#]/)[0].split('/').filter(Boolean).at(-1);
const db = ouvrirBase(process.env.DOSSIER_DONNEES || fileURLToPath(new URL('../donnees', import.meta.url)));

const lire = (filtre = '', ...valeurs) =>
  db.prepare(`
    SELECT g.id, g.titre, u.pseudo AS auteur, g.publie_le,
           (SELECT COUNT(*) FROM parties p WHERE p.grille_id = g.id) AS joueurs
    FROM grilles g JOIN utilisateurs u ON u.id = g.auteur_id ${filtre} ORDER BY g.modifie_le DESC`).all(...valeurs);

const afficher = (lignes) =>
  console.table(Object.fromEntries(lignes.map((g) => [g.id, {
    Titre: g.titre || 'Sans titre',
    Auteur: g.auteur,
    État: g.publie_le ? 'publiée' : 'brouillon',
    'Joueurs inscrits': g.joueurs,
  }])));

async function agir() {
  if (action === 'liste') {
    const toutes = lire();
    return toutes.length ? afficher(toutes) : console.log('Aucune grille.');
  }
  if (!['retirer', 'supprimer'].includes(action) || !id) {
    process.exitCode = 1;
    return console.log('Utilisation : npm run grilles [retirer <id> | supprimer <id>]');
  }
  const [g] = lire('WHERE g.id = ?', id);
  if (!g) {
    process.exitCode = 1;
    return console.log(`Aucune grille « ${id} ». Lancez « npm run grilles » pour voir la liste.`);
  }
  afficher([g]);
  if (action === 'retirer') {
    db.prepare('UPDATE grilles SET publie_le = NULL WHERE id = ?').run(id);
    return console.log('Grille retirée du site. Elle reste dans les brouillons de son auteur.');
  }
  const console_ = createInterface({ input: process.stdin, output: process.stdout });
  const reponse = await console_.question('Supprimer définitivement cette grille et les parties en cours ? (oui/non) ');
  console_.close();
  if (reponse.trim().toLowerCase() !== 'oui') return console.log('Rien n’a été supprimé.');
  db.prepare('DELETE FROM grilles WHERE id = ?').run(id);
  console.log('Grille supprimée.');
}

await agir();
db.close();
