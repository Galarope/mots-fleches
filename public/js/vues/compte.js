import { api } from '../api.js';
import { confirmer, h, message } from '../dom.js';
import { carte } from './accueil.js';

export const prive = true;

export async function creer(app) {
  const { creees, jouees } = await api('GET', '/moi/grilles');

  const onglets = {
    remplies: ['Remplies', jouees.filter((g) => g.partie.terminee), 'Les grilles que vous terminez apparaîtront ici.'],
    'en-cours': ['En cours', jouees.filter((g) => !g.partie.terminee), 'Aucune grille commencée.'],
    publiees: ['Publiées', creees.filter((g) => g.publieLe), 'Vous n’avez encore publié aucune grille.'],
    brouillons: ['Brouillons', creees.filter((g) => !g.publieLe), 'Aucun brouillon.'],
  };
  let actif = new URLSearchParams(location.search).get('onglet');
  if (!Object.hasOwn(onglets, actif)) actif = 'remplies';

  const barre = h('div.onglets', { role: 'tablist', 'aria-label': 'Mes grilles' });
  const contenu = h('div', { role: 'tabpanel' });

  async function supprimer(g) {
    const ok = await confirmer({
      titre: `Supprimer « ${g.titre || 'Sans titre'} » ?`,
      texte: g.publieLe
        ? 'La grille disparaîtra du site, y compris pour les joueurs qui l’ont commencée. Cette action est définitive.'
        : 'Ce brouillon sera supprimé définitivement.',
      oui: 'Supprimer',
      danger: true,
    });
    if (!ok) return;
    try {
      await api('DELETE', `/grilles/${g.id}`);
    } catch (e) {
      return message(e.message, { erreur: true });
    }
    for (const o of Object.values(onglets)) o[1] = o[1].filter((x) => x.id !== g.id);
    message('Grille supprimée');
    dessiner();
  }

  function dessiner() {
    barre.replaceChildren(...Object.entries(onglets).map(([cle, [nom, liste]]) =>
      h('button', {
        type: 'button', role: 'tab', 'aria-selected': String(cle === actif),
        onclick() {
          actif = cle;
          app.remplacer(`/mes-grilles?onglet=${cle}`);
          dessiner();
          barre.querySelector('[aria-selected="true"]').focus();
        },
      }, nom, h('span.compte', {}, liste.length))));

    const [, liste, vide] = onglets[actif];
    const aMoi = actif === 'publiees' || actif === 'brouillons';
    contenu.replaceChildren(
      liste.length
        ? h('ul.cartes', {}, liste.map((g) => carte(g, aMoi ? {
            href: actif === 'brouillons' ? `/modifier/${g.id}` : undefined,
            date: g.publieLe ?? g.modifieLe,
            etat: false,
            actions: [
              h('a.lien', { href: `/modifier/${g.id}` }, 'Modifier'),
              h('button.lien', { type: 'button', onclick: () => supprimer(g) }, 'Supprimer'),
            ],
          } : undefined)))
        : h('div.vide', {}, h('p', {}, vide),
            aMoi
              ? h('a.bouton.principal', { href: '/nouvelle' }, 'Poster une grille')
              : h('a.bouton', { href: '/' }, 'Choisir une grille')),
    );
  }
  dessiner();

  return { titre: 'Mes grilles', el: h('section', {}, h('div.titre-page', {}, h('h1', {}, 'Mes grilles'), h('a', { href: '/mot-de-passe' }, 'Changer de mot de passe')), barre, contenu) };
}
