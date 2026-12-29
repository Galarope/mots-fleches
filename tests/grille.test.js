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

test('les mots d’une case vers le haut ou la gauche se lisent dans le bon sens', () => {
  const g = G.grilleVide(4, 4);
  g.cases = [...'ABCD', ...'EFGH', ...'IJKL', ...'MNOP'].map((s) => ({ k: 'l', s }));
  g.cases[10] = { k: 'c', d: [{ t: 'haut', a: 'u' }, { t: 'gauche', a: 'l' }, { t: 'haut puis droite', a: 'ur' }] };
  g.cases[1] = { k: 'c', d: [{ t: 'gauche puis bas', a: 'ld' }] };
  assert.deepEqual(G.mots(g).map((m) => G.lire(g, m.cases)), ['AEIM', 'CG', 'IJ', 'GH']);
  assert.equal(G.nettoyer(g).cases[10].d.length, 3);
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

test('les espaces et tirets d’une réponse deviennent des traits entre les lettres', () => {
  assert.deepEqual(G.decouper('cerf-volant'), { mot: 'CERFVOLANT', traits: ['', '', '', '-', '', '', '', '', '', ''] });
  assert.deepEqual(G.decouper(' de  là- '), { mot: 'DELA', traits: ['', ' ', '', ''] });
  const g = G.grilleVide(4, 4);
  g.cases[0] = { k: 'l', s: 'A', td: '-', tb: 'x' };
  assert.deepEqual(G.nettoyer(g).cases[0], { k: 'l', s: 'A', td: '-' });
});
