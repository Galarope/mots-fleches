import { FLECHES, normaliser, voisin } from './grille.js';
import { fleche, h } from './dom.js';

const TAILLE_MIN = 46;
const TAILLE_MIN_LARGE = 30;
const LARGEUR_MOBILE = 900; // comme dans style.css
const LARGEUR_PAGE = 1140;
const MARGES = 40;
const PLACE_MENU = 408; // marges, menu de droite et espace qui le sépare de la grille
const TAILLE_MAX = 73; // dix colonnes occupent alors toute la largeur
// Densité de pixels à l’ouverture du site : elle change quand on zoome dans le navigateur.
const DENSITE_DEPART = globalThis.devicePixelRatio || 1;
const TEMOIN = '\u200b'; // garde le champ non vide pour détecter « effacer » sur mobile
// Bords d’une définition, dans l’ordre où les textes s’empilent : la flèche sort du plus proche.
const BORDS = ['en-haut', 'a-droite', 'a-gauche', 'en-bas'];
const bord = ({ a }) => {
  const { dx, dy } = FLECHES[a];
  if (dx) return dx > 0 ? 'a-droite' : 'a-gauche';
  return dy > 0 ? 'en-bas' : 'en-haut';
};
const surCote = (b) => b === 'a-droite' || b === 'a-gauche';

/**
 * Affiche une grille et reçoit la saisie. La même classe sert à remplir et à créer.
 * actions : clic(i, numéro de la définition visée ou -1), lettre(s), effacer(), touche(evenement) → true si traitée
 */
export class Plateau {
  constructor(actions) {
    this.actions = actions;
    this.cases = [];
    this.champ = h('input.saisie', {
      type: 'text', inputmode: 'text', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false',
      autocorrect: 'off', 'aria-label': 'Saisie dans la grille',
    });
    this.zone = h('div.cases', { lang: 'fr' });
    this.el = h('div.plateau', {}, this.zone);
    this.champ.value = TEMOIN;
    this.zone.addEventListener('mousedown', (e) => e.preventDefault()); // ne pas perdre la saisie en cliquant
    this.zone.addEventListener('click', (e) => {
      const c = e.target.closest('[data-i]');
      if (!c) return;
      // Valide d'abord un champ en cours d'édition ailleurs sur la page.
      if (document.activeElement !== this.champ) document.activeElement?.blur?.();
      actions.clic(Number(c.dataset.i), Number(e.target.closest('[data-n]')?.dataset.n ?? -1));
      this.focus();
    });
    this.#glisser();
    this.champ.addEventListener('keydown', (e) => {
      if (!e.isComposing && actions.touche(e)) e.preventDefault();
    });
    this.champ.addEventListener('input', (e) => this.#saisie(e));
    this.champ.addEventListener('focus', () => this.el.classList.add('active'));
    this.champ.addEventListener('blur', () => this.el.classList.remove('active'));

    // « resize » suit aussi le zoom du navigateur, qui change la taille des pixels.
    this.redimensionner = () => this.#dimensionner();
    addEventListener('resize', this.redimensionner);
    this.observateur = new ResizeObserver(this.redimensionner);
    this.observateur.observe(this.el);
  }

  /** Clic droit maintenu : on attrape la grille pour la déplacer. */
  #glisser() {
    let depart = null;
    const lacher = () => {
      depart = null;
      this.el.classList.remove('glisse');
    };
    this.el.addEventListener('contextmenu', (e) => e.preventDefault());
    this.el.addEventListener('pointerdown', (e) => {
      if (e.button !== 2 || e.pointerType !== 'mouse') return;
      depart = { x: e.clientX, y: e.clientY };
      this.el.setPointerCapture(e.pointerId);
      this.el.classList.add('glisse');
    });
    this.el.addEventListener('pointermove', (e) => {
      if (!depart) return;
      const dx = depart.x - e.clientX;
      const dy = depart.y - e.clientY;
      depart = { x: e.clientX, y: e.clientY };
      // En largeur c'est la grille qui défile, et la page pour ce qui reste ; en hauteur, la page.
      const avant = this.el.scrollLeft;
      this.el.scrollLeft += dx;
      scrollBy(dx - (this.el.scrollLeft - avant), dy);
    });
    this.el.addEventListener('pointerup', lacher);
    this.el.addEventListener('lostpointercapture', lacher);
  }

  #saisie(e) {
    const { value } = this.champ;
    if (e.inputType?.startsWith('delete') && value.length < TEMOIN.length) {
      this.actions.effacer();
    } else {
      const lettres = normaliser(value);
      if (!lettres && e.isComposing) return; // accent en attente de sa lettre
      if (lettres) this.actions.lettre(lettres.at(-1));
    }
    this.champ.value = TEMOIN;
  }

  focus() {
    this.champ.focus({ preventScroll: true });
    this.champ.setSelectionRange(TEMOIN.length, TEMOIN.length);
  }

  rendre(g, lettreDe) {
    this.g = g;
    this.lettreDe = lettreDe;
    this.zone.style.setProperty('--w', g.w);
    this.cases = g.cases.map((_, i) => h('div', { 'data-i': i }));
    this.zone.replaceChildren(...this.cases, this.champ);
    g.cases.forEach((_, i) => this.majCase(i, false));
    this.#dimensionner(true);
    // Les mesures de texte dépendent de la police.
    document.fonts.load('10px Lambda').then(() => this.#ajusterTout());
  }

  majCase(i, ajuster = true) {
    const c = this.g.cases[i];
    const el = this.cases[i];
    const etats = [...el.classList].filter((x) => x.startsWith('est-'));
    if (c.k === 'l') {
      el.className = 'case lettre';
      // Trait entre deux parties d'un mot (« cerf-volant »).
      for (const [cle, dx, dy] of [['td', 1, 0], ['tb', 0, 1]]) {
        if (c[cle] && this.g.cases[voisin(this.g, i, dx, dy)]?.k === 'l') el.classList.add(`trait-${cle}`);
      }
      el.replaceChildren(h('span', {}, this.lettreDe(i)));
    } else if (c.k === 'x') {
      el.className = 'case noire';
      el.replaceChildren();
    } else {
      el.className = c.d.length ? 'case def' : 'case def vierge';
      // Comme dans une grille imprimée : la définition du haut sort à droite, celle du bas descend.
      const defs = [...c.d].sort((a, b) => BORDS.indexOf(bord(a)) - BORDS.indexOf(bord(b)));
      const rangs = {};
      // Deux flèches sur le même bord : rien ne dirait laquelle est à qui. Chaque paire texte-flèche a sa couleur.
      const couleur = (d) => {
        const voisines = defs.filter((x) => bord(x) === bord(d));
        return !surCote(bord(d)) && voisines.length > 1 ? `paire-${voisines.indexOf(d) + 1}` : null;
      };
      el.replaceChildren(
        h('div.textes', {}, defs.map((d) =>
          h('div', { 'data-n': c.d.indexOf(d), class: couleur(d) }, h('span', {}, d.t)))),
        ...defs.flatMap((d, n) => {
          const f = FLECHES[d.a];
          if (voisin(this.g, i, f.dx, f.dy) < 0) return [];
          const b = bord(d);
          const dessin = fleche(d.a, b);
          // En haut et en bas, les flèches se partagent la largeur ; sur les côtés, chacune suit son texte.
          const rang = (rangs[b] = (rangs[b] ?? -1) + 1);
          const pos = surCote(b) ? (n + 0.5) / defs.length : (rang + 0.5) / defs.filter((x) => bord(x) === b).length;
          dessin.dataset.def = c.d.indexOf(d);
          if (couleur(d)) dessin.classList.add(couleur(d));
          dessin.style.setProperty('--pos', `${pos * 100}%`);
          return [dessin];
        }),
      );
      if (ajuster) this.#ajuster(el);
    }
    el.classList.add(...etats);
  }

  /** marques : { actif: index, mot: [index], source: { def, n }, fausses: Set } */
  marquer({ actif = -1, mot = [], source, fausses } = {}) {
    const dansMot = new Set(mot);
    this.cases.forEach((el, i) => {
      el.classList.toggle('est-actif', i === actif);
      el.classList.toggle('est-mot', dansMot.has(i));
      el.classList.toggle('est-fausse', Boolean(fausses?.has(i)));
    });
    this.zone.querySelector('.est-source')?.classList.remove('est-source');
    if (source) this.cases[source.def].querySelector(`[data-n="${source.n}"]`)?.classList.add('est-source');
    const el = this.cases[actif];
    if (el) {
      this.champ.style.left = `${el.offsetLeft}px`;
      this.champ.style.top = `${el.offsetTop}px`;
    }
  }

  montrer(i) {
    this.cases[i]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  #dimensionner(force = false) {
    if (!this.g || !this.el.clientWidth) return;
    // Tout est mesuré comme si on n'avait pas zoomé : sinon la grille se réajuste à la fenêtre et annule le zoom.
    const zoom = devicePixelRatio / DENSITE_DEPART;
    const page = document.documentElement.clientWidth * zoom;
    const ordinateur = page > LARGEUR_MOBILE;
    const aCote = Math.min(page, LARGEUR_PAGE) - PLACE_MENU;
    // Si la grille ne tient pas à côté du menu, le menu passe au-dessus et la grille prend la largeur de la page.
    const grande = ordinateur && this.g.w * TAILLE_MIN > aCote;
    this.el.closest('.atelier')?.classList.toggle('grande', grande);
    let dispo = this.el.clientWidth * zoom;
    if (ordinateur) dispo = grande ? page - MARGES : aCote;
    // Sur un écran large, les cases rétrécissent davantage pour éviter de faire défiler la grille.
    const min = ordinateur ? TAILLE_MIN_LARGE : TAILLE_MIN;
    const voulue = Math.max(min, Math.min(TAILLE_MAX, (dispo - 2) / this.g.w));
    // Un nombre entier de pixels d'écran, même avec un zoom : toutes les cases sont identiques et carrées.
    const s = Math.floor(voulue * devicePixelRatio) / devicePixelRatio;
    if (s === this.taille && !force) return;
    this.taille = s;
    this.zone.style.setProperty('--s', `${s}px`);
    this.#ajusterTout();
  }

  #ajusterTout() {
    for (const el of this.cases) if (el.classList.contains('def')) this.#ajuster(el);
  }

  /** Cherche la plus grande taille de texte qui tient ; coupe les mots en dernier recours. */
  #ajuster(el) {
    if (!this.taille || !el.isConnected) return;
    const textes = el.firstElementChild;
    const depart = Math.min(14, this.taille * 0.21);
    const tient = () =>
      textes.scrollHeight <= textes.clientHeight && [...textes.children].every((d) => d.scrollWidth <= d.clientWidth);
    this.#chercherTaille(textes, depart, tient);
    // La définition la plus longue prend plus de place : sa flèche suit.
    for (const f of el.querySelectorAll('.a-droite, .a-gauche')) {
      const d = textes.querySelector(`[data-n="${f.dataset.def}"]`);
      f.style.setProperty('--pos', `${((d.offsetTop + d.offsetHeight / 2) / el.clientHeight) * 100}%`);
    }
  }

  #chercherTaille(textes, depart, tient) {
    for (const [coupe, min] of [['', 8.5], ['coupe', 6.5], ['coupe-tout', 5.5]]) {
      textes.className = `textes ${coupe}`;
      for (let t = depart; t >= min; t -= 0.5) {
        textes.style.fontSize = `${t}px`;
        if (tient()) return;
      }
    }
  }

  detruire() {
    this.observateur.disconnect();
    removeEventListener('resize', this.redimensionner);
  }
}
