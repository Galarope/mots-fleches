// Modèle d'une grille. Ce module est partagé : le navigateur et le serveur
// appliquent exactement les mêmes règles.
//
// grille = { titre, w, h, cases: [...] }  (cases rangées ligne par ligne)
// case   = { k: 'l', s: 'A' }                     lettre ('' si vide)
//        | { k: 'c', d: [{ t: 'texte', a: 'r' }] } 1 ou 2 définitions
//        | { k: 'x' }                              case noire

export const MIN = 4;
export const MAX = 20;
export const MAX_TEXTE = 90;
export const MAX_TITRE = 60;

// Où commence le mot par rapport à la définition, puis dans quel sens il se lit.
export const FLECHES = {
  r: { dx: 1, dy: 0, sens: 'h', nom: 'À droite, vers la droite' },
  d: { dx: 0, dy: 1, sens: 'v', nom: 'En dessous, vers le bas' },
  rd: { dx: 1, dy: 0, sens: 'v', nom: 'À droite, puis vers le bas' },
  dr: { dx: 0, dy: 1, sens: 'h', nom: 'En dessous, puis vers la droite' },
};

export const lettreVide = () => ({ k: 'l', s: '' });

export function grilleVide(w = 10, h = 13) {
  return { titre: '', w, h, cases: Array.from({ length: w * h }, lettreVide) };
}

/** « Œuvré » → « OEUVRE » : majuscules sans accents, lettres seulement. */
export function normaliser(texte) {
  return String(texte)
    .replace(/œ/gi, 'OE')
    .replace(/æ/gi, 'AE')
    .normalize('NFD')
    .toUpperCase()
    .replace(/[^A-Z]/g, '');
}

/** Index de la case voisine, ou -1 hors de la grille. */
export function voisin(g, i, dx, dy) {
  const x = (i % g.w) + dx;
  const y = Math.floor(i / g.w) + dy;
  return x < 0 || y < 0 || x >= g.w || y >= g.h ? -1 : y * g.w + x;
}

const pas = (g, i, sens, n = 1) => (sens === 'h' ? voisin(g, i, n, 0) : voisin(g, i, 0, n));
const estLettre = (g, i) => i >= 0 && g.cases[i].k === 'l';

/** Cases couvertes par le mot qui part de la définition `i` avec la flèche `a`. */
export function chemin(g, i, a) {
  const f = FLECHES[a];
  const res = [];
  for (let c = voisin(g, i, f.dx, f.dy); estLettre(g, c); c = pas(g, c, f.sens)) res.push(c);
  return res;
}

/** Tous les mots définis : { def, n, a, sens, texte, cases }. */
export function mots(g) {
  const res = [];
  g.cases.forEach((c, i) => {
    if (c.k !== 'c') return;
    c.d.forEach((d, n) => {
      const cases = chemin(g, i, d.a);
      if (cases.length) res.push({ def: i, n, a: d.a, sens: FLECHES[d.a].sens, texte: d.t, cases });
    });
  });
  return res;
}

/** Suites d'au moins deux lettres, définies ou non, dans un sens donné. */
export function suites(g, sens) {
  const res = [];
  for (let i = 0; i < g.cases.length; i++) {
    if (!estLettre(g, i) || estLettre(g, pas(g, i, sens, -1))) continue;
    const s = [];
    for (let c = i; estLettre(g, c); c = pas(g, c, sens)) s.push(c);
    if (s.length > 1) res.push(s);
  }
  return res;
}

export const lire = (g, cases) => cases.map((i) => g.cases[i].s || '·').join('');

/**
 * Relève ce qui ne va pas. Les « erreur » empêchent de publier,
 * les « conseil » sont seulement signalés.
 */
export function controler(g) {
  const res = [];
  const erreur = (msg, i = null) => res.push({ niveau: 'erreur', msg, case: i });
  const conseil = (msg, i = null) => res.push({ niveau: 'conseil', msg, case: i });

  if (!g.titre.trim()) erreur('La grille n’a pas de titre');

  const vides = g.cases.flatMap((c, i) => (c.k === 'l' && !c.s ? [i] : []));
  if (vides.length) {
    erreur(vides.length === 1 ? 'Une case n’a pas de lettre' : `${vides.length} cases n’ont pas de lettre`, vides[0]);
  }

  const couvertes = new Set();
  const departs = new Map();
  let nbMots = 0;
  const sansTexte = [];
  g.cases.forEach((c, i) => {
    if (c.k !== 'c') return;
    if (!c.d.length) erreur('Case définition vide', i);
    c.d.forEach((d) => {
      const nom = d.t.trim() ? `« ${d.t.trim()} »` : 'Une définition';
      if (!d.t.trim()) sansTexte.push(i);
      const p = chemin(g, i, d.a);
      if (p.length < 2) return erreur(`${nom} ne pointe vers aucun mot`, i);
      nbMots++;
      p.forEach((x) => couvertes.add(x));
      const cle = FLECHES[d.a].sens + p[0];
      if (departs.has(cle)) conseil(`${nom} désigne un mot déjà défini`, i);
      departs.set(cle, true);
      if (estLettre(g, pas(g, p[0], FLECHES[d.a].sens, -1))) {
        conseil(`${nom} commence au milieu d’un mot`, i);
      }
    });
  });
  if (sansTexte.length) {
    erreur(sansTexte.length === 1 ? 'Une définition n’a pas de texte' : `${sansTexte.length} définitions n’ont pas de texte`, sansTexte[0]);
  }
  if (!nbMots) erreur('La grille ne contient aucun mot défini');

  const orphelines = g.cases.flatMap((c, i) => (c.k === 'l' && c.s && !couvertes.has(i) ? [i] : []));
  if (orphelines.length && nbMots) {
    erreur(
      orphelines.length === 1
        ? 'Une lettre n’appartient à aucun mot défini'
        : `${orphelines.length} lettres n’appartiennent à aucun mot défini`,
      orphelines[0],
    );
  }

  for (const sens of ['h', 'v']) {
    for (const s of suites(g, sens)) {
      if (departs.has(sens + s[0]) || s.some((i) => !g.cases[i].s)) continue;
      conseil(`${lire(g, s)} (${sens === 'h' ? 'horizontal' : 'vertical'}) n’a pas de définition`, s[0]);
    }
  }
  return res;
}

/** Contrôle et nettoie une grille reçue du réseau. Lève une erreur si elle est invalide. */
export function nettoyer(brut) {
  const refus = (m) => {
    throw Object.assign(new Error(m), { statut: 400 });
  };
  if (!brut || typeof brut !== 'object') refus('Grille invalide');
  const { w, h } = brut;
  for (const n of [w, h]) {
    if (!Number.isInteger(n) || n < MIN || n > MAX) refus(`Les dimensions vont de ${MIN} à ${MAX} cases`);
  }
  if (!Array.isArray(brut.cases) || brut.cases.length !== w * h) refus('Grille invalide');
  const texte = (t, max) => (typeof t === 'string' ? t.replace(/\s+/g, ' ').trim().slice(0, max) : '');
  const cases = brut.cases.map((c) => {
    if (c?.k === 'l') return { k: 'l', s: normaliser(typeof c.s === 'string' ? c.s : '').slice(0, 1) };
    if (c?.k === 'x') return { k: 'x' };
    if (c?.k === 'c' && Array.isArray(c.d) && c.d.length <= 2) {
      return {
        k: 'c',
        d: c.d.map((d) => {
          if (!d || !Object.hasOwn(FLECHES, d.a)) refus('Flèche inconnue');
          return { t: texte(d.t, MAX_TEXTE), a: d.a };
        }),
      };
    }
    return refus('Case invalide');
  });
  return { titre: texte(brut.titre, MAX_TITRE), w, h, cases };
}

/** Motif compact pour les vignettes : une lettre par case (l, c ou x). */
export const motif = (g) => g.cases.map((c) => c.k).join('');

/** Réponses d'un joueur : une chaîne d'une lettre par case, '.' si rien n'est écrit. */
export function nettoyerReponses(texte, m) {
  const t = typeof texte === 'string' && texte.length === m.length ? texte : '';
  let res = '';
  for (let i = 0; i < m.length; i++) res += m[i] === 'l' && /[A-Z]/.test(t[i] ?? '') ? t[i] : '.';
  return res;
}

export const compterRemplies = (reponses) => reponses.replaceAll('.', '').length;
export const compterLettres = (m) => m.replace(/[^l]/g, '').length;

/** Un tiers de la grille doit être rempli avant de pouvoir vérifier. */
export const seuilVerification = (total) => Math.ceil(total / 3);

/** Nombre de fois où un joueur peut faire apparaître ses erreurs dans une même grille. */
export const MAX_BONUS = 3;
