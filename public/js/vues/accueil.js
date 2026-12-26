import { api, local } from '../api.js';
import { dateCourte, h, icone, message, vignette } from '../dom.js';
import { compterRemplies } from '../grille.js';

export function carte(g, { href = `/grille/${g.id}`, date = g.publieLe, etat = true, actions } = {}) {
  let partie = g.partie;
  if (!partie) {
    const p = local.lire(g.id);
    if (p?.reponses) partie = { remplies: compterRemplies(p.reponses), terminee: p.terminee };
  }
  let suivi = null;
  if (etat && partie?.terminee) suivi = h('span.etat.fini', {}, icone('coche'), 'Terminée');
  else if (etat && partie?.remplies) suivi = h('span.etat', {}, `${Math.floor((partie.remplies / g.total) * 100)} % remplie`);
  return h('li.carte', {},
    h('a', { href },
      h('div.cadre', {}, vignette(g)),
      h('h2', {}, g.titre || 'Sans titre'),
      h('p', {}, `${g.auteur} · ${g.w} × ${g.h}`),
      h('p', {}, suivi ?? dateCourte(date))),
    actions && h('div.actions', {}, actions));
}

export async function creer(app) {
  const q = new URLSearchParams(location.search).get('q') ?? '';
  const chercher = (depuis) => api('GET', `/grilles?q=${encodeURIComponent(q)}&depuis=${depuis}`);
  const premiere = await chercher(0);

  const liste = h('ul.cartes', {}, premiere.grilles.map((g) => carte(g)));
  const plus = h('button', {
    type: 'button',
    async onclick() {
      plus.disabled = true;
      try {
        const r = await chercher(liste.children.length);
        liste.append(...r.grilles.map((g) => carte(g)));
        plus.hidden = !r.suite;
      } catch (e) {
        message(e.message, { erreur: true });
      }
      plus.disabled = false;
    },
  }, 'Voir plus de grilles');
  plus.hidden = !premiere.suite;

  const champ = h('input', { type: 'search', name: 'q', value: q, placeholder: 'Titre ou auteur', 'aria-label': 'Chercher une grille', maxlength: 60 });
  const recherche = h('form.recherche', {
    role: 'search',
    onsubmit(e) {
      e.preventDefault();
      const t = champ.value.trim();
      app.aller(t ? `/?q=${encodeURIComponent(t)}` : '/');
    },
  }, icone('loupe'), champ);

  let vide = null;
  if (!premiere.grilles.length) {
    vide = q
      ? h('div.vide', {}, h('p', {}, `Aucune grille ne correspond à « ${q} ».`), h('a.bouton', { href: '/' }, 'Voir toutes les grilles'))
      : h('div.vide', {}, h('p', {}, 'Aucune grille n’a encore été publiée.'),
          h('a.bouton.principal', { href: '/nouvelle' }, 'Créer la première'));
  }

  return {
    titre: '',
    el: h('section', {},
      h('div.titre-page', {}, h('h1', {}, q ? `Résultats pour « ${q} »` : 'Grilles à remplir'), recherche),
      vide ?? liste,
      h('div.suite', {}, plus)),
  };
}
