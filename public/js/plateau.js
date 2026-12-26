import { FLECHES, normaliser, voisin } from './grille.js';
import { fleche, h } from './dom.js';

const TAILLE_MIN = 46;
const TAILLE_MAX = 73; // dix colonnes occupent alors toute la largeur
const TEMOIN = '\u200b'; // garde le champ non vide pour détecter « effacer » sur mobile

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
      el.replaceChildren(h('span', {}, this.lettreDe(i)));
    } else if (c.k === 'x') {
      el.className = 'case noire';
      el.replaceChildren();
    } else {
      el.className = 'case def';
      // Comme dans une grille imprimée : la définition du haut sort à droite, celle du bas descend.
      const sortDroite = (d) => FLECHES[d.a].dx === 1;
      const defs = [...c.d].sort((a, b) => sortDroite(b) - sortDroite(a));
      const enBas = defs.filter((d) => !sortDroite(d)).length;
      let nBas = 0;
      el.replaceChildren(
        h('div.textes', {}, defs.map((d) => h('div', { 'data-n': c.d.indexOf(d) }, h('span', {}, d.t)))),
        ...defs.flatMap((d, n) => {
          const f = FLECHES[d.a];
          if (voisin(this.g, i, f.dx, f.dy) < 0) return [];
          const dessin = fleche(d.a, sortDroite(d) ? 'a-droite' : 'en-bas');
          const pos = sortDroite(d) ? (n + 0.5) / defs.length : (nBas++ + 0.5) / enBas;
          dessin.dataset.def = c.d.indexOf(d);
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
    const voulue = Math.max(TAILLE_MIN, Math.min(TAILLE_MAX, (this.el.clientWidth - 2) / this.g.w));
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
    for (const f of el.querySelectorAll('.a-droite')) {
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
