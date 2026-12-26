import { api } from '../api.js';
import { confirmer, fleche, h, icone, message, pluriel } from '../dom.js';
import {
  FLECHES, MAX, MAX_TEXTE, MAX_TITRE, MIN, chemin, controler, grilleVide, lettreVide, lire, mots, normaliser, voisin,
} from '../grille.js';
import { Plateau } from '../plateau.js';

export const prive = true;

const DEPLACEMENTS = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] };
const ORDRE = ['r', 'd', 'rd', 'dr'];

export async function creer(app, idInitial) {
  let id = idInitial ?? null;
  let publiee = false;
  let g = grilleVide();
  if (id) {
    const r = await api('GET', `/grilles/${id}/edition`);
    g = r.grille;
    publiee = r.publiee;
  }

  let actif = 0;
  let sens = 'h';

  // --- Historique et enregistrement ----------------------------------------
  const passe = [];
  const futur = [];
  let groupe = null;
  let version = 0;
  let enregistree = 0;
  let minuteur = null;
  let envoi = null;
  const modifie = () => version !== enregistree;

  const instantane = () => JSON.stringify({ g, actif, sens });

  /** Toute modification passe par ici. `cle` regroupe la frappe continue en une seule étape. */
  function modifier(faire, cle = null) {
    if (!cle || cle !== groupe) {
      passe.push(instantane());
      if (passe.length > 200) passe.shift();
    }
    groupe = cle;
    futur.length = 0;
    faire();
    apresModification();
  }
  function apresModification() {
    version++;
    majOutils();
    majControle();
    clearTimeout(minuteur);
    // Un brouillon déjà créé s'enregistre tout seul. Une grille publiée attend une action explicite.
    if (id && !publiee) minuteur = setTimeout(() => enregistrer({ auto: true }), 1500);
  }
  function voyager(de, vers) {
    if (!de.length) return;
    vers.push(instantane());
    ({ g, actif, sens } = JSON.parse(de.pop()));
    groupe = null;
    champTitre.value = g.titre;
    apresModification();
    toutDessiner();
  }
  const annuler = () => voyager(passe, futur);
  const retablir = () => voyager(futur, passe);

  async function enregistrer({ publier = false, auto = false } = {}) {
    clearTimeout(minuteur);
    while (envoi) await envoi.catch(() => {});
    const v = version;
    envoi = api(id ? 'PUT' : 'POST', id ? `/grilles/${id}` : '/grilles', { grille: g, publier });
    majOutils();
    try {
      const r = await envoi;
      if (!id) app.remplacer(`/modifier/${r.id}`);
      id = r.id;
      publiee = r.publiee;
      enregistree = v;
      if (!auto && !publier) message('Brouillon enregistré');
      return true;
    } catch (e) {
      const texte = e.statut === 401
        ? 'Votre session a expiré. Reconnectez-vous dans un autre onglet, puis enregistrez à nouveau.'
        : e.message;
      message(texte, { erreur: true });
      return false;
    } finally {
      envoi = null;
      majOutils();
    }
  }

  async function publier() {
    document.activeElement?.blur?.();
    const erreurs = controler(g).filter((x) => x.niveau === 'erreur');
    if (erreurs.length) {
      message(`Encore ${pluriel(erreurs.length, 'point')} à corriger avant de publier`, { erreur: true });
      return suivreRemarque(erreurs[0]);
    }
    const dejaPubliee = publiee;
    if (await enregistrer({ publier: true })) {
      message(dejaPubliee ? 'Grille mise à jour' : 'Grille publiée');
      app.aller(`/grille/${id}`);
    }
  }

  async function brouillon() {
    document.activeElement?.blur?.();
    if (publiee) {
      const ok = await confirmer({
        titre: 'Repasser en brouillon ?',
        texte: 'La grille ne sera plus visible sur le site jusqu’à ce que vous la publiiez à nouveau.',
        oui: 'Repasser en brouillon',
      });
      if (!ok) return;
    }
    enregistrer();
  }

  // --- Barre du haut --------------------------------------------------------
  const champTitre = h('input.titre', {
    value: g.titre, placeholder: 'Titre de la grille', 'aria-label': 'Titre de la grille', maxlength: MAX_TITRE,
    oninput: () => modifier(() => { g.titre = champTitre.value; }, 'titre'),
  });
  const etat = h('p.etat-sauvegarde', { role: 'status' });
  const boutonAnnuler = h('button.rond', { type: 'button', 'aria-label': 'Annuler', title: 'Annuler (Ctrl+Z)', onclick: annuler }, icone('annuler'));
  const boutonRetablir = h('button.rond', { type: 'button', 'aria-label': 'Rétablir', title: 'Rétablir (Ctrl+Y)', onclick: retablir }, icone('retablir'));
  const boutonBrouillon = h('button', { type: 'button', onclick: brouillon });
  const boutonPublier = h('button.principal', { type: 'button', onclick: publier });
  const apercu = h('input', { type: 'checkbox', onchange: () => plateau.el.classList.toggle('sans-lettres', apercu.checked) });

  function compteurTaille(nom, cle) {
    const valeur = h('output');
    const changer = (n) => modifier(() => redimensionner(cle === 'w' ? g.w + n : g.w, cle === 'h' ? g.h + n : g.h));
    const moins = h('button.rond', { type: 'button', 'aria-label': `Retirer : ${nom}`, onclick: () => changer(-1) }, icone('moins'));
    const plus = h('button.rond', { type: 'button', 'aria-label': `Ajouter : ${nom}`, onclick: () => changer(1) }, icone('plus'));
    return {
      el: h('div.taille', {}, h('span', {}, nom), moins, valeur, plus),
      maj() {
        valeur.textContent = g[cle];
        moins.disabled = g[cle] <= MIN;
        plus.disabled = g[cle] >= MAX;
      },
    };
  }
  const tailles = [compteurTaille('Colonnes', 'w'), compteurTaille('Lignes', 'h')];

  function redimensionner(w, haut) {
    const x = Math.min(actif % g.w, w - 1);
    const y = Math.min(Math.floor(actif / g.w), haut - 1);
    g = {
      ...g, w, h: haut,
      cases: Array.from({ length: w * haut }, (_, i) => {
        const cx = i % w;
        const cy = Math.floor(i / w);
        return cx < g.w && cy < g.h ? g.cases[cy * g.w + cx] : lettreVide();
      }),
    };
    actif = y * w + x;
    toutDessiner();
  }

  function majOutils() {
    boutonAnnuler.disabled = !passe.length;
    boutonRetablir.disabled = !futur.length;
    tailles.forEach((t) => t.maj());
    boutonBrouillon.textContent = publiee ? 'Repasser en brouillon' : 'Enregistrer le brouillon';
    boutonBrouillon.disabled = Boolean(envoi) || (Boolean(id) && !publiee && !modifie());
    boutonPublier.textContent = publiee ? 'Mettre à jour' : 'Publier';
    boutonPublier.disabled = Boolean(envoi);
    if (envoi) etat.textContent = 'Enregistrement…';
    else if (modifie()) etat.textContent = 'Modifications non enregistrées';
    else if (publiee) etat.textContent = 'Grille publiée';
    else etat.textContent = id ? 'Brouillon enregistré' : 'Nouvelle grille';
  }

  // --- Grille ---------------------------------------------------------------
  const motEn = (i, s) => mots(g).find((m) => m.sens === s && m.cases.includes(i));

  function choisir(i, nouveauSens = sens) {
    actif = i;
    sens = nouveauSens;
    groupe = null;
    majSelection();
    majFiche();
  }
  function majSelection() {
    const c = g.cases[actif];
    if (c.k === 'l') {
      const m = motEn(actif, sens);
      // Sans définition, on surligne quand même la suite de lettres en cours.
      plateau.marquer({ actif, mot: m?.cases ?? ligne(actif), source: m });
    } else {
      plateau.marquer({ actif, mot: c.k === 'c' ? c.d.flatMap((d) => chemin(g, actif, d.a)) : [] });
    }
    plateau.montrer(actif);
    plateau.champ.setAttribute('aria-label',
      `Ligne ${Math.floor(actif / g.w) + 1}, colonne ${(actif % g.w) + 1}, ${
        c.k === 'l' ? `lettre ${c.s || 'vide'}` : c.k === 'x' ? 'case noire' : 'case définition'}`);
  }
  function ligne(i) {
    const [dx, dy] = sens === 'h' ? [1, 0] : [0, 1];
    const res = [i];
    for (const d of [1, -1]) {
      for (let j = voisin(g, i, dx * d, dy * d); j >= 0 && g.cases[j].k === 'l'; j = voisin(g, j, dx * d, dy * d)) res.push(j);
    }
    return res;
  }
  const avancer = (n) => {
    const j = sens === 'h' ? voisin(g, actif, n, 0) : voisin(g, actif, 0, n);
    if (j >= 0 && g.cases[j].k === 'l') actif = j;
  };

  /** Flèches encore utilisables depuis la case `i`. */
  const flechesLibres = (i) => {
    const prises = g.cases[i].k === 'c' ? g.cases[i].d.map((d) => d.a) : [];
    return ORDRE.filter((a) => !prises.includes(a) && chemin(g, i, a).length);
  };
  function mettreType(i, k) {
    if (g.cases[i].k === k) return;
    modifier(() => { convertir(i, k); });
    plateau.majCase(i);
    choisir(i);
  }
  function convertir(i, k) {
    if (k === 'c') {
      g.cases[i] = { k: 'c', d: [] };
      g.cases[i].d.push({ t: '', a: flechesLibres(i)[0] ?? (voisin(g, i, 1, 0) >= 0 ? 'r' : 'd') });
    } else g.cases[i] = k === 'x' ? { k: 'x' } : lettreVide();
  }

  const plateau = new Plateau({
    clic(i) {
      choisir(i, i === actif && plateau.el.classList.contains('active') ? (sens === 'h' ? 'v' : 'h') : sens);
    },
    lettre(s) {
      if (g.cases[actif].k !== 'l') {
        return message('Cette case n’accueille pas de lettre. Suppr la transforme en case lettre.');
      }
      modifier(() => { g.cases[actif].s = s; }, 'frappe');
      plateau.majCase(actif);
      avancer(1);
      majSelection();
      majFiche();
    },
    effacer() {
      if (g.cases[actif].k !== 'l') return;
      if (!g.cases[actif].s) avancer(-1);
      if (g.cases[actif].s) {
        modifier(() => { g.cases[actif].s = ''; }, 'frappe');
        plateau.majCase(actif);
      }
      majSelection();
      majFiche();
    },
    touche(e) {
      if (e.ctrlKey || e.metaKey) {
        const k = e.key.toLowerCase();
        if (k === 'z') (e.shiftKey ? retablir : annuler)();
        else if (k === 'y') retablir();
        else return false;
        return true;
      }
      if (e.altKey) return false;
      if (DEPLACEMENTS[e.key]) {
        const [dx, dy] = DEPLACEMENTS[e.key];
        const j = voisin(g, actif, dx, dy);
        if (j >= 0) choisir(j, dx ? 'h' : 'v');
        return true;
      }
      if (e.key === ' ') choisir(actif, sens === 'h' ? 'v' : 'h');
      else if (e.key === 'Enter') {
        if (g.cases[actif].k !== 'c') mettreType(actif, 'c');
        fiche.querySelector('textarea')?.focus();
      } else if (e.key === 'Delete') {
        if (g.cases[actif].k !== 'l') mettreType(actif, 'l');
        else if (g.cases[actif].s) {
          modifier(() => { g.cases[actif].s = ''; });
          plateau.majCase(actif);
          majFiche();
        }
      } else {
        if (e.key === 'Escape') plateau.champ.blur();
        return false;
      }
      return true;
    },
  });

  // --- Fiche de la case sélectionnée ------------------------------------------
  const fiche = h('div.fiche');
  let rafraichir = []; // mises à jour sur place, sans reconstruire les champs

  function majFiche() {
    const i = actif;
    const c = g.cases[i];
    rafraichir = [];
    const type = h('div.segments', { role: 'group', 'aria-label': 'Type de case' },
      [['l', 'Lettre'], ['c', 'Définition'], ['x', 'Noire']].map(([k, nom]) =>
        h('button', {
          type: 'button', 'aria-pressed': String(c.k === k),
          onclick() {
            mettreType(i, k);
            if (k === 'c') fiche.querySelector('textarea')?.focus();
            else plateau.focus();
          },
        }, nom)));
    fiche.replaceChildren(type, ...(c.k === 'c' ? ficheDefinition(i, c) : c.k === 'l' ? ficheLettre(i) : [
      h('p.aide', {}, 'Case pleine, sans lettre ni définition. Pratique dans un coin où aucune flèche ne peut partir.'),
    ]));
  }

  function ficheLettre(i) {
    const deux = [['h', 'Horizontal'], ['v', 'Vertical']].flatMap(([s, nom]) => {
      const m = motEn(i, s);
      return m ? [h('button.mot', { type: 'button', onclick: () => { choisir(m.def); fiche.querySelectorAll('textarea')[m.n]?.focus(); } },
        h('small', {}, nom), h('b', {}, lire(g, m.cases)), h('span', {}, m.texte || 'Définition à écrire'))] : [];
    });
    return [
      ...deux,
      h('p.aide', {}, deux.length
        ? 'Tapez les lettres directement dans la grille.'
        : 'Tapez une lettre, ou faites de cette case une définition pour y placer un mot.'),
    ];
  }

  function ficheDefinition(i, c) {
    const blocs = c.d.map((d, n) => blocDefinition(i, c, d, n));
    const libres = flechesLibres(i);
    if (c.d.length < 2) {
      blocs.push(h('button', {
        type: 'button', disabled: !libres.length,
        onclick() {
          modifier(() => { c.d.push({ t: '', a: libres[0] }); });
          plateau.majCase(i);
          choisir(i);
          [...fiche.querySelectorAll('textarea')].at(-1).focus();
        },
      }, icone('plus'), c.d.length ? 'Ajouter une seconde définition' : 'Ajouter une définition'));
    }
    return blocs;
  }

  function blocDefinition(i, c, d, n) {
    const texte = h('textarea', {
      rows: 2, maxlength: MAX_TEXTE, id: `texte-${n}`, placeholder: 'Ex. : Hôtel palmé',
      oninput() {
        modifier(() => { d.t = texte.value.replace(/\n/g, ' '); }, `texte-${i}-${n}`);
        plateau.majCase(i);
      },
      onkeydown(e) {
        if (e.key === 'Enter') { e.preventDefault(); reponse.focus(); }
        if (e.key === 'Escape') plateau.focus();
      },
    });
    texte.value = d.t;

    const boutons = ORDRE.map((a) => h('button', {
      type: 'button', 'aria-pressed': String(d.a === a), 'aria-label': FLECHES[a].nom, title: FLECHES[a].nom,
      disabled: d.a !== a && !flechesLibres(i).includes(a),
      onclick() {
        modifier(() => { d.a = a; });
        plateau.majCase(i);
        choisir(i);
        fiche.querySelectorAll('.fleches')[n]?.querySelector('[aria-pressed="true"]').focus();
      },
    }, fleche(a)));

    const info = h('small', { id: `info-${n}` });
    const reponse = h('input.reponse', {
      id: `reponse-${n}`, autocomplete: 'off', spellcheck: 'false', autocapitalize: 'characters', 'aria-describedby': `info-${n}`,
      oninput: () => majInfo(true),
      onchange: () => placerReponse(i, d, reponse),
      onkeydown(e) {
        if (e.key === 'Enter') { e.preventDefault(); plateau.focus(); }
        if (e.key === 'Escape') { maj(); plateau.focus(); }
      },
    });

    function majInfo(enSaisie) {
      const place = chemin(g, i, d.a).length;
      const n2 = normaliser(reponse.value).length;
      info.classList.toggle('erreur', n2 > place);
      if (!place) info.textContent = 'Cette flèche ne pointe vers aucune case lettre.';
      else if (n2 > place) info.textContent = `Trop long : ${n2} lettres pour ${pluriel(place, 'case')}.`;
      else if (enSaisie && n2 && n2 < place) info.textContent = `${pluriel(n2, 'lettre')} sur ${place}. La case suivante fermera le mot.`;
      else info.textContent = pluriel(place, 'case');
    }
    function maj() {
      const p = chemin(g, i, d.a);
      const actuel = lire(g, p);
      const complet = p.length > 0 && !actuel.includes('·');
      reponse.value = complet ? actuel : '';
      reponse.placeholder = complet || !/[A-Z]/.test(actuel) ? 'Le mot à placer' : actuel;
      majInfo(false);
    }
    maj();
    rafraichir.push(maj);

    return h('fieldset.definition', {},
      h('div.ligne', {},
        h('label', { for: `texte-${n}` }, c.d.length > 1 ? `Définition ${n + 1}` : 'Définition'),
        c.d.length > 1 && h('button.rond', {
          type: 'button', 'aria-label': `Retirer la définition ${n + 1}`,
          onclick() {
            modifier(() => { c.d.splice(n, 1); });
            plateau.majCase(i);
            choisir(i);
            plateau.focus();
          },
        }, icone('croix'))),
      texte,
      h('div.fleches', { role: 'group', 'aria-label': 'Sens de la flèche' }, boutons),
      h('label', { for: `reponse-${n}` }, 'Réponse'),
      reponse, info);
  }

  /** Écrit le mot dans la grille et ferme la case qui suit si elle est libre. */
  function placerReponse(i, d, champ) {
    const mot = normaliser(champ.value);
    const p = chemin(g, i, d.a);
    if (mot.length < 2 || mot.length > p.length || mot === lire(g, p)) return;
    const autre = FLECHES[d.a].sens === 'h' ? [0, 1] : [1, 0];
    const croise = (c) => [1, -1].some((s) => g.cases[voisin(g, c, autre[0] * s, autre[1] * s)]?.s);
    const cases = p.slice(0, mot.length);
    const remplacees = cases.filter((c, n) => g.cases[c].s && g.cases[c].s !== mot[n] && croise(c)).length;
    const suivante = p[mot.length];

    modifier(() => {
      cases.forEach((c, n) => { g.cases[c].s = mot[n]; });
      if (suivante !== undefined && !g.cases[suivante].s) {
        convertir(suivante, 'c');
        if (!chemin(g, suivante, g.cases[suivante].d[0].a).length) convertir(suivante, 'x');
        plateau.majCase(suivante);
      }
    });
    cases.forEach((c) => plateau.majCase(c));
    rafraichir.forEach((f) => f());
    majSelection();
    if (remplacees) {
      message(`${pluriel(remplacees, 'lettre')} de mots croisés ${remplacees > 1 ? 'remplacées' : 'remplacée'}`,
        { action: { nom: 'Annuler', faire: annuler } });
    }
  }

  // --- Contrôle ---------------------------------------------------------------
  const controle = h('div.controle');
  function suivreRemarque(r) {
    if (r.case == null) return champTitre.focus();
    choisir(r.case);
    plateau.focus();
  }
  function majControle() {
    const tout = controler(g);
    const erreurs = tout.filter((x) => x.niveau === 'erreur');
    const conseils = tout.filter((x) => x.niveau === 'conseil');
    const liste = (l) => h('ul', {}, l.slice(0, 8).map((r) =>
      h('li', {}, h('button.lien', { type: 'button', onclick: () => suivreRemarque(r) }, r.msg))),
      l.length > 8 && h('li.aide', {}, `et ${pluriel(l.length - 8, 'autre')}`));
    controle.replaceChildren(
      ...(erreurs.length ? [h('h2', {}, 'À corriger avant de publier'), liste(erreurs)]
        : [h('p.pret', {}, icone('coche'), 'La grille est prête à être publiée')]),
      ...(conseils.length ? [h('h2', {}, 'À vérifier'), liste(conseils)] : []),
    );
  }

  function toutDessiner() {
    plateau.rendre(g, (i) => g.cases[i].s);
    majOutils();
    majSelection();
    majFiche();
  }

  toutDessiner();
  majControle();

  const avertir = (e) => { if (modifie()) e.preventDefault(); };
  addEventListener('beforeunload', avertir);

  return {
    titre: id ? 'Modifier une grille' : 'Nouvelle grille',
    el: h('section.atelier.editeur', {},
      h('div.barre', {},
        champTitre,
        h('div.actions', {}, etat, boutonBrouillon, boutonPublier)),
      h('div.principal-col', {},
        h('div.outils', {}, tailles.map((t) => t.el), h('div.groupe', {}, boutonAnnuler, boutonRetablir),
          h('label.coche', {}, apercu, 'Masquer les lettres')),
        plateau.el,
        h('p.aide.clavier', {},
          h('kbd', {}, 'Entrée'), ' définition, puis réponse ', h('kbd', {}, 'Espace'), ' changer de sens ',
          h('kbd', {}, 'Suppr'), ' case lettre')),
      h('aside.panneau', {}, fiche, controle)),
    pret: () => (id ? plateau.focus() : champTitre.focus()),
    async quitter() {
      document.activeElement?.blur?.();
      if (!modifie()) return true;
      if (id && !publiee && (await enregistrer({ auto: true }))) return true;
      return confirmer({
        titre: 'Quitter sans enregistrer ?',
        texte: 'Vos dernières modifications seront perdues.',
        oui: 'Quitter', non: 'Rester', danger: true,
      });
    },
    detruire() {
      clearTimeout(minuteur);
      removeEventListener('beforeunload', avertir);
      plateau.detruire();
    },
  };
}
