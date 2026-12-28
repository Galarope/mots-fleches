import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../public/js/grille.js';
import { grilleExemple } from '../scripts/donnees-exemple.js';

test('la grille d’exemple est complète et sans remarque', () => {
  const g = grilleExemple();
  assert.deepEqual(G.controler(g), []);
  const trouves = G.mots(g).map((m) => G.lire(g, m.cases));
  for (const mot of ['INEGALES', 'ANIMALERIE', 'AME', 'IBIS', 'LETTRES', 'MIROITER', 'NENETTE', 'TAPENADE', 'YETI', 'RELUI', 'OIL']) {
    assert.ok(trouves.includes(mot), mot);
  }
});

test('normaliser retire accents et ligatures', () => {
  assert.equal(G.normaliser('Cœur d’été ÇA'), 'COEURDETECA');
});

test('controler signale lettres vides, titre absent et définitions perdues', () => {
  const g = G.grilleVide(4, 4);
  g.cases[3] = { k: 'c', d: [{ t: 'Nulle part', a: 'r' }] };
  const msgs = G.controler(g).map((x) => x.msg);
  assert.ok(msgs.includes('La grille n’a pas de titre'));
  assert.ok(msgs.includes('15 cases n’ont pas de lettre'));
  assert.ok(msgs.includes('« Nulle part » ne pointe vers aucun mot'));
});

test('controler signale les lettres hors de tout mot et les mots sans définition', () => {
  const g = grilleExemple();
  g.cases[0].d.pop(); // retire « ANIMALERIE »
  const c = G.controler(g);
  assert.ok(c.some((x) => x.niveau === 'conseil' && x.msg.startsWith('ANIMALERIE')));
  assert.ok(c.some((x) => x.niveau === 'erreur' && x.msg.startsWith('Une lettre')));
});

test('nettoyer refuse les données malformées', () => {
  assert.throws(() => G.nettoyer(null));
  assert.throws(() => G.nettoyer({ w: 4, h: 4, cases: [] }));
  assert.throws(() => G.nettoyer({ ...G.grilleVide(4, 4), w: 99 }));
  const g = G.grilleVide(4, 4);
  g.cases[0] = { k: 'c', d: [{ t: 'x', a: 'constructor' }] };
  assert.throws(() => G.nettoyer(g));
  g.cases[0] = { k: 'l', s: 'été', intrus: 1 };
  assert.deepEqual(G.nettoyer(g).cases[0], { k: 'l', s: 'E' });
});

test('nettoyer accepte jusqu’à 30 × 30 cases', () => {
  for (const [w, h] of [[27, 17], [30, 30]]) assert.equal(G.nettoyer(G.grilleVide(w, h)).cases.length, w * h);
  assert.throws(() => G.nettoyer(G.grilleVide(31, 17)));
  assert.throws(() => G.nettoyer(G.grilleVide(17, 31)));
});

test('le seuil est d’un tiers, arrondi au-dessus', () => {
  assert.equal(G.seuilVerification(90), 30);
  assert.equal(G.seuilVerification(91), 31);
});
