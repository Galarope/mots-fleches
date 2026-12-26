import { api } from './api.js';
import { h, icone, message, svg } from './dom.js';
import * as accueil from './vues/accueil.js';
import * as jouer from './vues/jouer.js';
import * as editeur from './vues/editeur.js';
import * as compte from './vues/compte.js';
import * as connexion from './vues/connexion.js';
import * as motDePasse from './vues/mot-de-passe.js';
import * as credits from './vues/credits.js';

const page = document.getElementById('page');
const routes = [
  [/^\/$/, accueil],
  [/^\/grille\/(\w+)$/, jouer],
  [/^\/nouvelle$/, editeur],
  [/^\/modifier\/(\w+)$/, editeur],
  [/^\/mes-grilles$/, compte],
  [/^\/mot-de-passe$/, motDePasse],
  [/^\/connexion$/, connexion],
  [/^\/credits$/, credits],
];

/** Partagé avec toutes les vues. */
export const app = {
  moi: null,
  aller,
  remplacer: (chemin) => {
    history.replaceState(null, '', chemin);
    adresse = chemin;
  },
  definirMoi(moi) {
    app.moi = moi;
    entete();
  },
};

let vue = null; // { el, titre, quitter?(): bool | Promise<bool>, detruire?() }
let adresse = location.pathname + location.search;
let tour = 0;

async function aller(chemin, { remplace = false } = {}) {
  if (vue?.quitter && !(await vue.quitter())) return;
  history[remplace ? 'replaceState' : 'pushState'](null, '', chemin);
  await afficher();
}

async function afficher() {
  const n = ++tour;
  adresse = location.pathname + location.search;
  vue?.detruire?.();
  vue = null;
  entete();
  const [motif, module] = routes.find(([m]) => m.test(location.pathname)) ?? [];
  let suivante;
  try {
    if (!module) throw Object.assign(new Error('Cette page n’existe pas.'), { statut: 404 });
    if (module.prive && !app.moi) {
      return aller(`/connexion?suite=${encodeURIComponent(adresse)}`, { remplace: true });
    }
    suivante = await module.creer(app, ...location.pathname.match(motif).slice(1));
  } catch (e) {
    if (!e.statut && e.statut !== 0) console.error(e);
    suivante = {
      titre: 'Page indisponible',
      el: h('section.vide', {}, h('h1', {}, 'Page indisponible'), h('p', {}, e.message),
        h('a.bouton', { href: '/' }, 'Voir toutes les grilles')),
    };
  }
  if (n !== tour) return suivante.detruire?.(); // une autre page a été demandée entre-temps
  vue = suivante;
  document.title = vue.titre ? `${vue.titre} · Mots fléchés` : 'Mots fléchés';
  page.replaceChildren(vue.el);
  scrollTo(0, 0);
  page.focus({ preventScroll: true });
  vue.pret?.();
}

function entete() {
  const ici = location.pathname;
  const lien = (href, nom, classe = '') =>
    h(`a${classe}`, { href, 'aria-current': ici === href ? 'page' : null }, nom);
  const sombre = () =>
    (document.documentElement.dataset.theme ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'sombre' : 'clair')) === 'sombre';
  const theme = h('button.rond', {
    type: 'button',
    'aria-label': sombre() ? 'Passer en mode clair' : 'Passer en mode sombre',
    onclick() {
      const t = sombre() ? 'clair' : 'sombre';
      document.documentElement.dataset.theme = t;
      try { localStorage.setItem('theme', t); } catch { /* choix gardé pour cette visite */ }
      entete();
    },
  }, icone(sombre() ? 'soleil' : 'lune'));

  document.getElementById('entete').replaceChildren(
    h('nav.entete', { 'aria-label': 'Navigation principale' },
      h('a.marque', { href: '/' },
        svg('0 0 32 32', '<rect class="m-fond" width="32" height="32" rx="6"/><path class="m-trait" d="M8 9h12v9"/><path class="m-tete" d="M14 17h12l-6 8z"/>'),
        h('span', {}, 'Mots fléchés')),
      h('div.liens', {},
        lien('/', 'Grilles'),
        app.moi && lien('/mes-grilles', 'Mes grilles')),
      h('div.liens.fin', {},
        theme,
        app.moi
          ? [
              h('a.pseudo', { href: '/mot-de-passe', title: 'Changer de mot de passe', 'aria-current': ici === '/mot-de-passe' ? 'page' : null }, app.moi.pseudo),
              h('button.discret', { type: 'button', onclick: deconnecter }, 'Se déconnecter'),
              !/^\/(nouvelle|modifier)/.test(ici) && lien('/nouvelle', 'Poster une grille', '.bouton.principal'),
            ]
          : lien('/connexion', 'Se connecter', '.bouton'))),
  );
}

async function deconnecter() {
  if (vue?.quitter && !(await vue.quitter())) return;
  try {
    await api('POST', '/deconnexion', {});
  } catch (e) {
    return message(e.message, { erreur: true });
  }
  app.moi = null;
  if (vue) vue.quitter = null;
  message('Vous êtes déconnecté');
  await aller('/');
}

document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="/"]');
  if (!a || e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || a.target) return;
  if (/\.\w+$/.test(a.pathname)) return;
  e.preventDefault();
  aller(a.getAttribute('href'));
});

addEventListener('popstate', async () => {
  const cible = location.pathname + location.search;
  if (vue?.quitter) {
    history.pushState(null, '', adresse); // reste sur place le temps de répondre
    if (!(await vue.quitter())) return;
    history.replaceState(null, '', cible);
  }
  await afficher();
});

try {
  app.moi = (await api('GET', '/moi')).moi;
} catch { /* la page affichera elle-même l'erreur réseau */ }
await afficher();
