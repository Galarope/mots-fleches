import { api, local } from '../api.js';
import { confirmer, copierLien, fleche, h, icone, message, pluriel } from '../dom.js';
import { compterRemplies, MAX_BONUS, mots as motsDe, nettoyerReponses, seuilVerification, voisin } from '../grille.js';
import { Plateau } from '../plateau.js';

const FLECHES_CLAVIER = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] };
const DUREE_BONUS = 10; // secondes

export async function creer(app, id) {
  const g = await api('GET', `/grilles/${id}`);
  const mots = motsDe(g);
  const seuil = seuilVerification(g.total);

  // --- Progression : sur le compte si connecté, sinon dans le navigateur ---
  let partie = g.partie;
  const locale = local.lire(id);
  let aEnvoyer = false;
  if (app.moi && locale && !compterRemplies(partie?.reponses ?? '')) {
    // Grille commencée avant de se connecter : elle rejoint le compte.
    partie = {
      reponses: locale.reponses,
      terminee: partie?.terminee ?? false,
      bonus: Math.max(partie?.bonus ?? 0, locale.bonus ?? 0),
    };
    aEnvoyer = true;
  } else if (!app.moi) partie = locale;

  const rep = [...nettoyerReponses(partie?.reponses, g.motif)];
  const remplies = () => rep.filter((x) => x !== '.').length;
  let finie = Boolean(partie?.terminee) && remplies() === g.total;
  let dejaFinie = Boolean(partie?.terminee);
  let bonus = partie?.bonus ?? 0; // déjà utilisés
  const fausses = new Set(); // visibles seulement pendant un bonus

  let minuteur = null;
  let signale = false;
  async function enregistrer(options) {
    clearTimeout(minuteur);
    minuteur = null;
    const reponses = rep.join('');
    if (!app.moi) return void local.ecrire(id, { reponses, terminee: dejaFinie, bonus });
    try {
      await api('PUT', `/grilles/${id}/partie`, { reponses, bonus }, options);
      local.effacer(id);
      signale = false;
    } catch (e) {
      if (!signale) message(`Progression non enregistrée. ${e.message}`, { erreur: true });
      signale = true;
    }
  }
  const planifier = () => {
    if (!app.moi) return void enregistrer();
    clearTimeout(minuteur);
    minuteur = setTimeout(enregistrer, 800);
  };
  const vider = () => {
    if (minuteur) enregistrer({ keepalive: true });
  };
  addEventListener('pagehide', vider);

  // --- Sélection ----------------------------------------------------------
  let actif = -1;
  let mot = null;

  const motEn = (i, sens) => mots.find((m) => m.sens === sens && m.cases.includes(i));
  function choisir(i, sens = mot?.sens ?? 'h') {
    actif = i;
    mot = motEn(i, sens) ?? motEn(i, sens === 'h' ? 'v' : 'h') ?? null;
    majSelection();
  }
  function choisirMot(m) {
    mot = m;
    actif = m.cases[0];
    majSelection();
  }
  const majMarques = () => plateau.marquer({ actif, mot: mot?.cases, source: mot, fausses });
  function majSelection() {
    majMarques();
    if (actif >= 0) plateau.montrer(actif);
    indice.replaceChildren(
      ...(mot
        ? [fleche(mot.a), h('strong', {}, mot.texte), h('span', {}, pluriel(mot.cases.length, 'lettre'))]
        : [h('span', {}, 'Choisissez une case ou une définition pour commencer.')]),
    );
    if (mot) {
      plateau.champ.setAttribute('aria-label',
        `${mot.texte}, lettre ${mot.cases.indexOf(actif) + 1} sur ${mot.cases.length}${rep[actif] !== '.' ? `, ${rep[actif]}` : ''}`);
    }
  }

  function ecrire(i, s) {
    rep[i] = s;
    if (fausses.delete(i) && !fausses.size) cacherErreurs();
    plateau.majCase(i);
    resultat.textContent = '';
    planifier();
    majPanneau();
  }

  const plateau = new Plateau({
    clic(i, n) {
      const c = g.cases[i];
      if (c.k === 'c') {
        const siens = mots.filter((m) => m.def === i);
        const m = siens.find((x) => x.n === n) ?? siens[0];
        if (m) choisirMot(m);
      } else if (c.k === 'l') {
        choisir(i, i === actif && mot ? (mot.sens === 'h' ? 'v' : 'h') : undefined);
      }
    },
    lettre(s) {
      if (actif < 0 || finie) return;
      ecrire(actif, s);
      const suivante = mot?.cases[mot.cases.indexOf(actif) + 1];
      if (suivante !== undefined) actif = suivante;
      majSelection();
    },
    effacer() {
      if (actif < 0 || finie) return;
      if (rep[actif] === '.') {
        const avant = mot?.cases[mot.cases.indexOf(actif) - 1];
        if (avant !== undefined) actif = avant;
      }
      if (rep[actif] !== '.') ecrire(actif, '.');
      majSelection();
    },
    touche(e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return false;
      if (FLECHES_CLAVIER[e.key]) {
        const [dx, dy] = FLECHES_CLAVIER[e.key];
        let i = actif;
        do i = voisin(g, i, dx, dy); while (i >= 0 && g.cases[i].k !== 'l');
        if (i >= 0) choisir(i, dx ? 'h' : 'v');
        return true;
      }
      if (e.key === ' ') {
        if (actif >= 0) choisir(actif, mot?.sens === 'h' ? 'v' : 'h');
        return true;
      }
      if (e.key === 'Tab') {
        const m = mots[mots.indexOf(mot) + (e.shiftKey ? -1 : 1)];
        if (m) choisirMot(m);
        return Boolean(m); // au bout de la liste, Tab sort de la grille
      }
      if (e.key === 'Delete') {
        if (actif >= 0 && !finie && rep[actif] !== '.') ecrire(actif, '.');
        return true;
      }
      if (e.key === 'Escape') plateau.champ.blur();
      return false;
    },
  });

  // --- Panneau ------------------------------------------------------------
  const indice = h('div.indice', { 'aria-live': 'off' });
  const compteur = h('p.compteur');
  const jauge = h('div.jauge', { role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': g.total, 'aria-label': 'Cases remplies' },
    h('i'), h('b', { title: 'Un tiers de la grille' }));
  jauge.lastChild.style.left = `${(seuil / g.total) * 100}%`;
  const aide = h('p.aide');
  const resultat = h('p.resultat', { role: 'status' });
  const boutonVerifier = h('button.principal.large', { type: 'button', onclick: verifier }, 'Vérifier les réponses');
  const boutonBonus = h('button.large', { type: 'button', onclick: montrerErreurs });
  const aideBonus = h('p.aide');
  const blocBonus = h('div.bonus', {}, boutonBonus, aideBonus);
  const boutonEffacer = h('button.lien', { type: 'button', onclick: recommencer });

  function majPanneau() {
    const n = remplies();
    compteur.textContent = `${n} / ${g.total} cases remplies`;
    jauge.firstChild.style.width = `${(n / g.total) * 100}%`;
    jauge.setAttribute('aria-valuenow', n);
    boutonVerifier.disabled = occupe || n < seuil;
    boutonVerifier.hidden = finie;
    aide.hidden = finie || n >= seuil;
    aide.textContent = `Encore ${pluriel(seuil - n, 'case')} à remplir avant de pouvoir vérifier.`;
    blocBonus.hidden = finie;
    boutonBonus.disabled = occupe || n < seuil || bonus >= MAX_BONUS || fausses.size > 0;
    boutonBonus.textContent = fausses.size ? `Erreurs visibles encore ${resteBonus()} s` : 'Montrer les erreurs';
    aideBonus.textContent = bonus >= MAX_BONUS
      ? `Vos ${MAX_BONUS} bonus sont utilisés pour cette grille.`
      : `Bonus : les lettres mal placées en rouge pendant ${DUREE_BONUS} secondes. Il en reste ${MAX_BONUS - bonus} sur ${MAX_BONUS}.`;
    boutonEffacer.textContent = finie ? 'Recommencer la grille' : 'Tout effacer';
    boutonEffacer.hidden = !n;
    plateau.el.classList.toggle('finie', finie);
    resultat.classList.toggle('fini', finie);
    if (finie) resultat.textContent = 'Grille terminée, bravo !';
  }

  // --- Vérification et bonus ------------------------------------------------
  let occupe = false;
  /** Envoie les réponses à corriger, puis passe le résultat à suite(r, envoi). */
  async function corriger(action, suite) {
    if (occupe) return;
    occupe = true;
    majPanneau();
    clearTimeout(minuteur);
    minuteur = null;
    const envoi = rep.join('');
    try {
      const r = await api('POST', `/grilles/${id}/${action}`, { reponses: envoi });
      if (envoi !== rep.join('')) planifier(); // saisie poursuivie pendant l'attente
      suite(r, envoi);
    } catch (e) {
      bonus = Math.max(bonus, e.donnees?.bonus ?? 0); // bonus utilisés sur un autre appareil
      message(e.message, { erreur: true });
      planifier();
    }
    occupe = false;
    majPanneau();
  }

  function verifier() {
    return corriger('verifier', (r, envoi) => {
      if (r.terminee && envoi === rep.join('')) {
        finie = dejaFinie = true;
        if (!app.moi) enregistrer();
        plateau.zone.classList.add('fete');
      } else {
        // Arrondi vers le bas : 100 % veut dire aucune erreur.
        const pourcent = Math.floor((r.justes * 100) / r.remplies);
        resultat.replaceChildren(
          h('span.justes', {}, pluriel(r.justes, 'lettre bien placée', 'lettres bien placées')),
          h('span.erreurs', {}, pluriel(r.remplies - r.justes, 'lettre mal placée', 'lettres mal placées')),
          h('span.reussite', {}, `${pourcent}\u00a0% de réussite`));
      }
    });
  }

  let finBonus = 0;
  let horlogeBonus = null;
  const resteBonus = () => Math.max(1, Math.ceil((finBonus - Date.now()) / 1000));
  function montrerErreurs() {
    return corriger('bonus', (r, envoi) => {
      if (!r.fausses.length) {
        resultat.textContent = 'Aucune lettre mal placée : votre bonus n’est pas utilisé.';
        return;
      }
      bonus = r.bonus ?? bonus + 1;
      if (!app.moi) enregistrer();
      for (const i of r.fausses) if (rep[i] === envoi[i]) fausses.add(i);
      resultat.textContent = '';
      if (!fausses.size) return;
      finBonus = Date.now() + DUREE_BONUS * 1000;
      clearInterval(horlogeBonus);
      horlogeBonus = setInterval(() => {
        if (Date.now() >= finBonus) cacherErreurs();
        majPanneau();
      }, 250);
      majMarques();
    });
  }
  function cacherErreurs() {
    clearInterval(horlogeBonus);
    fausses.clear();
    majMarques();
  }

  async function recommencer() {
    const ok = await confirmer({
      titre: finie ? 'Recommencer cette grille ?' : 'Effacer toutes vos réponses ?',
      texte: finie ? 'Vos lettres seront effacées. La grille restera dans vos grilles terminées.' : 'Les lettres saisies seront perdues.',
      oui: finie ? 'Recommencer' : 'Tout effacer',
    });
    if (!ok) return;
    rep.fill('.');
    cacherErreurs();
    finie = false;
    resultat.textContent = '';
    plateau.zone.classList.remove('fete');
    rep.forEach((_, i) => plateau.majCase(i, false));
    plateau.rendre(g, (i) => (rep[i] === '.' ? '' : rep[i]));
    enregistrer();
    majPanneau();
    majSelection();
  }

  g.cases.forEach((c) => { if (c.k === 'l') c.s = ''; });
  plateau.rendre(g, (i) => (rep[i] === '.' ? '' : rep[i]));
  // Sert à l'onde de lettres quand la grille est terminée.
  plateau.cases.forEach((el, i) => el.style.setProperty('--rang', (i % g.w) + Math.floor(i / g.w)));
  majPanneau();
  majSelection();
  if (aEnvoyer) enregistrer();

  const el = h('section.atelier.jouer', {},
    h('div.principal-col', {},
      h('div.titre-grille', {},
        h('h1', {}, g.titre),
        h('p', {}, 'par ', h('a', { href: `/?q=${encodeURIComponent(g.auteur)}` }, g.auteur))),
      indice,
      plateau.el),
    h('aside.panneau', {},
      compteur, jauge, boutonVerifier, aide, resultat, blocBonus,
      h('div.liens-panneau', {},
        h('button.lien', { type: 'button', onclick: () => copierLien(`/grille/${id}`) }, icone('lien'), 'Copier le lien'),
        g.aMoi && h('a.lien', { href: `/modifier/${id}` }, 'Modifier la grille'),
        boutonEffacer),
      !app.moi && h('p.aide', {}, 'Vos réponses sont gardées dans ce navigateur. ',
        h('a', { href: `/connexion?suite=/grille/${id}` }, 'Connectez-vous'), ' pour les retrouver partout.'),
      h('details.raccourcis', {}, h('summary', {}, 'Raccourcis clavier'),
        h('dl', {},
          h('dt', {}, 'Espace'), h('dd', {}, 'changer de sens'),
          h('dt', {}, 'Tab'), h('dd', {}, 'mot suivant'),
          h('dt', {}, 'Flèches'), h('dd', {}, 'se déplacer'),
          h('dt', {}, 'Clic droit maintenu'), h('dd', {}, 'faire glisser la grille')))));

  return {
    titre: g.titre,
    el,
    detruire() {
      vider();
      clearInterval(horlogeBonus);
      removeEventListener('pagehide', vider);
      plateau.detruire();
    },
  };
}
