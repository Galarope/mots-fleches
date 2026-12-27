import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes, scryptSync } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { creerApp } from '../serveur/app.js';
import { ouvrirBase } from '../serveur/base.js';
import { grilleVide } from '../public/js/grille.js';
import { grilleExemple } from '../scripts/donnees-exemple.js';

const dossier = mkdtempSync(join(tmpdir(), 'mots-fleches-'));
// URL_TEST vise un serveur déjà lancé (le Worker local, sur une base vide) au lieu du serveur Node.
const externe = process.env.URL_TEST;
const nodeSeul = { skip: externe && 'propre au serveur Node' };
const serveur = externe ? null : creerApp({ dossier });
let base = externe;
before(() => serveur && new Promise((ok) => serveur.listen(0, () => { base = `http://localhost:${serveur.address().port}`; ok(); })));
after(async () => {
  serveur?.closeAllConnections();
  await new Promise((ok) => (serveur ? serveur.close(ok) : ok()));
  rmSync(dossier, { recursive: true, force: true });
});

function client() {
  let cookie = '';
  return async (methode, chemin, corps, entetes = {}) => {
    const r = await fetch(base + chemin, {
      method: methode,
      headers: { cookie, ...(corps && { 'Content-Type': 'application/json' }), ...entetes },
      body: corps && JSON.stringify(corps),
    });
    const sc = r.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0];
    return { statut: r.status, entetes: r.headers, ...(await r.json()) };
  };
}
const inscrit = async (pseudo) => {
  const c = client();
  assert.equal((await c('POST', '/api/inscription', { pseudo, mdp: 'motdepasse' })).statut, 200);
  return c;
};
const solution = grilleExemple().cases.map((c) => c.s ?? '.').join('');

test('comptes : inscription, doublon, connexion, déconnexion', async () => {
  const c = await inscrit('Élodie');
  assert.equal((await c('GET', '/api/moi')).moi.pseudo, 'Élodie');
  assert.equal((await client()('POST', '/api/inscription', { pseudo: 'éLODIE', mdp: 'motdepasse' })).statut, 409);
  assert.equal((await client()('POST', '/api/inscription', { pseudo: 'x', mdp: 'motdepasse' })).statut, 400);
  assert.equal((await client()('POST', '/api/inscription', { pseudo: 'court', mdp: 'abc' })).statut, 400);
  await c('POST', '/api/deconnexion', {});
  assert.equal((await c('GET', '/api/moi')).moi, null);
  assert.equal((await c('POST', '/api/connexion', { pseudo: 'élodie', mdp: 'faux' })).statut, 401);
  const r = await c('POST', '/api/connexion', { pseudo: 'élodie', mdp: 'motdepasse' });
  assert.equal(r.statut, 200);
  assert.match(r.entetes.get('set-cookie'), /HttpOnly; SameSite=Lax/);
});

test('les tentatives de connexion sont limitées', async () => {
  await inscrit('Cible');
  const c = client();
  for (let i = 0; i < 10; i++) await c('POST', '/api/connexion', { pseudo: 'cible', mdp: 'faux' });
  assert.equal((await c('POST', '/api/connexion', { pseudo: 'cible', mdp: 'motdepasse' })).statut, 429);
});

test('changer de mot de passe déconnecte les autres appareils', async () => {
  const ici = await inscrit('Change');
  const ailleurs = client();
  await ailleurs('POST', '/api/connexion', { pseudo: 'change', mdp: 'motdepasse' });
  const changer = (c, actuel, nouveau) => c('POST', '/api/moi/mdp', { actuel, nouveau });
  assert.equal((await changer(client(), 'motdepasse', 'nouveau-mdp')).statut, 401);
  assert.equal((await changer(ici, 'faux', 'nouveau-mdp')).statut, 403);
  assert.equal((await changer(ici, 'motdepasse', 'court')).statut, 400);
  assert.equal((await changer(ici, 'motdepasse', 'nouveau-mdp')).statut, 200);
  assert.equal((await ici('GET', '/api/moi')).moi.pseudo, 'Change');
  assert.equal((await ailleurs('GET', '/api/moi')).moi, null);
  assert.equal((await ailleurs('POST', '/api/connexion', { pseudo: 'change', mdp: 'motdepasse' })).statut, 401);
  assert.equal((await ailleurs('POST', '/api/connexion', { pseudo: 'change', mdp: 'nouveau-mdp' })).statut, 200);
});

test('un ancien hachage reste valable et se renforce à la connexion', nodeSeul, async () => {
  await inscrit('Ancien');
  const db = new DatabaseSync(join(dossier, 'mots-fleches.db'));
  const sel = randomBytes(16);
  const cle = scryptSync('motdepasse', sel, 32, { N: 2 ** 15, r: 8, p: 1, maxmem: 2 ** 26 });
  db.prepare("UPDATE utilisateurs SET mdp = ? WHERE cle = 'ancien'").run(`${sel.toString('base64')}:${cle.toString('base64')}`);
  for (let i = 0; i < 2; i++) {
    assert.equal((await client()('POST', '/api/connexion', { pseudo: 'ancien', mdp: 'motdepasse' })).statut, 200);
    assert.match(db.prepare("SELECT mdp FROM utilisateurs WHERE cle = 'ancien'").get().mdp, /^15,8,3:/);
  }
  assert.equal((await client()('POST', '/api/connexion', { pseudo: 'ancien', mdp: 'faux' })).statut, 401);
  db.close();
});

test('il faut un compte pour poster, et une grille valide pour publier', async () => {
  assert.equal((await client()('POST', '/api/grilles', { grille: grilleExemple(), publier: true })).statut, 401);
  const c = await inscrit('Auteur1');
  const r = await c('POST', '/api/grilles', { grille: grilleVide(), publier: true });
  assert.equal(r.statut, 422);
  assert.ok(r.erreurs.length);
});

test('un brouillon reste privé jusqu’à sa publication', async () => {
  const auteur = await inscrit('Auteur2');
  const autre = await inscrit('Autre2');
  const { id } = await auteur('POST', '/api/grilles', { grille: { ...grilleVide(), titre: 'Secret' } });
  assert.equal((await autre('GET', `/api/grilles/${id}`)).statut, 404);
  assert.equal((await autre('GET', `/api/grilles/${id}/edition`)).statut, 404);
  assert.equal((await autre('PUT', `/api/grilles/${id}`, { grille: grilleExemple() })).statut, 404);
  assert.equal((await autre('DELETE', `/api/grilles/${id}`)).statut, 404);
  assert.equal((await auteur('GET', '/api/grilles?q=secret')).grilles.length, 0);
  assert.equal((await auteur('GET', `/api/grilles/${id}/edition`)).grille.titre, 'Secret');

  await auteur('PUT', `/api/grilles/${id}`, { grille: { ...grilleExemple(), titre: 'Été 100%' }, publier: true });
  assert.equal((await client()('GET', '/api/grilles?q=ete')).grilles[0].id, id);
  assert.equal((await client()('GET', `/api/grilles?q=${encodeURIComponent('100%')}`)).grilles.length, 1);
  assert.equal((await client()('GET', `/api/grilles?q=${encodeURIComponent('%%')}`)).grilles.length, 0);
});

test('remplir : solution cachée, seuil d’un tiers, erreurs, fin de partie', async () => {
  const auteur = await inscrit('Auteur3');
  const { id } = await auteur('POST', '/api/grilles', { grille: grilleExemple(), publier: true });
  const anonyme = client();
  const g = await anonyme('GET', `/api/grilles/${id}`);
  assert.ok(g.cases.every((c) => c.s === undefined));
  assert.equal(g.total, [...solution].filter((x) => x !== '.').length);

  let n = 0;
  const partiel = (max) => { n = 0; return [...solution].map((x) => (x !== '.' && n++ < max ? x : '.')).join(''); };
  const tiers = Math.ceil(g.total / 3);
  assert.equal((await anonyme('POST', `/api/grilles/${id}/verifier`, { reponses: partiel(tiers - 1) })).statut, 422);
  const ok = await anonyme('POST', `/api/grilles/${id}/verifier`, { reponses: partiel(tiers) });
  assert.deepEqual([ok.justes, ok.remplies, ok.terminee], [tiers, tiers, false]);

  const i = solution.indexOf('A');
  const faux = `${solution.slice(0, i)}Z${solution.slice(i + 1)}`;
  const avecErreur = await anonyme('POST', `/api/grilles/${id}/verifier`, { reponses: faux });
  assert.deepEqual([avecErreur.justes, avecErreur.remplies], [g.total - 1, g.total]);
  assert.equal(avecErreur.fausses, undefined, 'l’emplacement des erreurs demande un bonus');
  assert.equal((await anonyme('PUT', `/api/grilles/${id}/partie`, { reponses: faux })).statut, 401);

  const joueur = await inscrit('Joueur3');
  await joueur('PUT', `/api/grilles/${id}/partie`, { reponses: faux });
  assert.equal((await joueur('GET', '/api/moi/grilles')).jouees[0].partie.terminee, false);
  assert.equal((await joueur('POST', `/api/grilles/${id}/verifier`, { reponses: solution })).terminee, true);
  await joueur('PUT', `/api/grilles/${id}/partie`, { reponses: '' });
  const { jouees } = await joueur('GET', '/api/moi/grilles');
  assert.equal(jouees[0].partie.terminee, true, 'recommencer ne retire pas la grille des terminées');
});

test('bonus : montre les erreurs, trois fois par grille', async () => {
  const auteur = await inscrit('Auteur4');
  const { id } = await auteur('POST', '/api/grilles', { grille: grilleExemple(), publier: true });
  const i = solution.indexOf('A');
  const faux = `${solution.slice(0, i)}Z${solution.slice(i + 1)}`;
  const bonus = (c, reponses) => c('POST', `/api/grilles/${id}/bonus`, { reponses });

  const joueur = await inscrit('Joueur4');
  assert.equal((await bonus(joueur, '')).statut, 422);
  const sansErreur = await bonus(joueur, solution);
  assert.deepEqual([sansErreur.fausses, sansErreur.bonus], [[], 0], 'sans erreur, le bonus est conservé');
  for (const n of [1, 2]) {
    const r = await bonus(joueur, faux);
    assert.deepEqual([r.fausses, r.bonus], [[i], n]);
  }
  await joueur('PUT', `/api/grilles/${id}/partie`, { reponses: '', bonus: 0 });
  assert.equal((await joueur('GET', `/api/grilles/${id}`)).partie.bonus, 2, 'recommencer ne rend pas les bonus');
  assert.equal((await bonus(joueur, faux)).bonus, 3);
  const refuse = await bonus(joueur, faux);
  assert.deepEqual([refuse.statut, refuse.bonus, refuse.fausses], [403, 3, undefined]);
  assert.equal((await joueur('POST', `/api/grilles/${id}/verifier`, { reponses: faux })).statut, 200);

  assert.deepEqual((await bonus(client(), faux)).fausses, [i]);
  const venu = await inscrit('Venu4');
  await venu('PUT', `/api/grilles/${id}/partie`, { reponses: faux, bonus: 99 });
  assert.equal((await bonus(venu, faux)).statut, 403, 'les bonus utilisés sans compte suivent le joueur');
});

test('une base d’avant les bonus est mise à jour', nodeSeul, () => {
  const ancien = mkdtempSync(join(tmpdir(), 'mots-fleches-'));
  try {
    let db = ouvrirBase(ancien);
    db.exec(`ALTER TABLE parties DROP COLUMN bonus;
      INSERT INTO utilisateurs VALUES (1, 'a', 'a', 'x', 0);
      INSERT INTO grilles VALUES ('g', 1, 't', 1, 1, '[]', 'l', '', 0, 0);
      INSERT INTO parties VALUES (1, 'g', 'A', 0, NULL);`);
    db.close();
    db = ouvrirBase(ancien);
    assert.deepEqual({ ...db.prepare('SELECT reponses, bonus FROM parties').get() }, { reponses: 'A', bonus: 0 });
    db.close();
  } finally {
    rmSync(ancien, { recursive: true, force: true });
  }
});

test('requêtes hostiles', async () => {
  const c = client();
  assert.equal((await c('POST', '/api/deconnexion', {}, { 'sec-fetch-site': 'cross-site' })).statut, 403);
  assert.equal((await c('POST', '/api/connexion', undefined, { 'Content-Type': 'text/plain' })).statut, 415);
  assert.equal((await c('GET', '/api/inconnu')).statut, 404);
  if (externe) return; // Cloudflare sert les fichiers lui-même
  for (const path of ['/../serveur/app.js', '/%2e%2e/package.json', '/..%5cserveur%5capp.js', '/%00.js']) {
    const statut = await new Promise((ok) => {
      request(base, { path }, (r) => { r.resume(); ok(r.statusCode); }).end();
    });
    assert.equal(statut, 404, path);
  }
});
