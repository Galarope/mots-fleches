/** h('button.principal', { onclick, 'aria-label': … }, 'texte', enfant…) */
export function h(balise, props = {}, ...enfants) {
  const [nom, ...classes] = balise.split('.');
  const el = document.createElement(nom || 'div');
  if (classes.length) el.className = classes.join(' ');
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className += ` ${v}`;
    else if (k === 'value' || k === 'disabled' || k === 'checked') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...enfants.flat(3).filter((e) => e != null && e !== false));
  return el;
}

const SVG = 'http://www.w3.org/2000/svg';
export function svg(viewBox, contenu, classe) {
  const el = document.createElementNS(SVG, 'svg');
  el.setAttribute('viewBox', viewBox);
  el.setAttribute('aria-hidden', 'true');
  if (classe) el.setAttribute('class', classe);
  el.innerHTML = contenu; // uniquement des tracés écrits dans ce code
  return el;
}

const TRAITS = {
  plus: '<path d="M10 4v12M4 10h12"/>',
  moins: '<path d="M4 10h12"/>',
  annuler: '<path d="M4 8h8a4 4 0 0 1 0 8H8M7 4.5 3.5 8 7 11.5"/>',
  retablir: '<path d="M16 8H8a4 4 0 0 0 0 8h4M13 4.5 16.500 8 13 11.500"/>',
  croix: '<path d="m5 5 10 10M15 5 5 15"/>',
  coche: '<path d="m4 10.500 4 4 8-9"/>',
  lien: '<path d="M8.500 11.500a3 3 0 0 0 4.200 0l2.600-2.600a3 3 0 0 0-4.200-4.200l-1 1M11.500 8.500a3 3 0 0 0-4.200 0l-2.600 2.600a3 3 0 0 0 4.200 4.200l1-1"/>',
  soleil: '<circle cx="10" cy="10" r="3.200"/><path d="M10 2.500v2M10 15.500v2M2.500 10h2M15.500 10h2M4.700 4.700l1.400 1.400M13.900 13.900l1.400 1.400M15.300 4.700l-1.400 1.400M6.100 13.900l-1.400 1.400"/>',
  lune: '<path d="M16 11.700A6.500 6.500 0 0 1 8.300 4a6.500 6.500 0 1 0 7.700 7.700z"/>',
  loupe: '<circle cx="9" cy="9" r="5"/><path d="m13 13 4 4"/>',
};
export const icone = (nom) =>
  svg('0 0 20 20', `<g fill="none" stroke="currentColor" stroke-width="1.600" stroke-linecap="round" stroke-linejoin="round">${TRAITS[nom]}</g>`, 'icone');

const FLECHES = {
  r: '<path d="M0 2.500 7 6 0 9.500z"/>',
  d: '<path d="M2.500 0 6 7 9.500 0z"/>',
  rd: '<path d="M0 2.300h6.700V6H5.300V3.700H0z"/><path d="M3 5.500h6L6 11z"/>',
  dr: '<path d="M2.300 0v6.700H6V5.300H3.700V0z"/><path d="M5.500 3v6L11 6z"/>',
  u: '<path d="M2.500 12 6 5 9.500 12z"/>',
  l: '<path d="M12 2.500 5 6 12 9.500z"/>',
};
// Les deux dernières formes sont des miroirs.
FLECHES.ur = `<g transform="matrix(1 0 0 -1 0 12)">${FLECHES.dr}</g>`;
FLECHES.ld = `<g transform="matrix(-1 0 0 1 12 0)">${FLECHES.rd}</g>`;
// Dans la grille la flèche touche le bord de sa case ; ailleurs elle est centrée.
const CENTREE = {
  r: '-2.5 0 12 12', d: '0 -2.5 12 12', rd: '-1.5 -0.5 12 12', dr: '-0.5 -1.5 12 12',
  u: '0 2.5 12 12', l: '2.5 0 12 12', ur: '-0.5 1.5 12 12', ld: '1.5 -0.5 12 12',
};
export const fleche = (a, position) =>
  svg(position ? '0 0 12 12' : CENTREE[a], FLECHES[a], `fleche ${position ?? ''}`);

/** Vignette d'une grille : seulement le dessin des cases, jamais les lettres. */
export function vignette({ motif, w, h: haut }) {
  let defs = '';
  let noires = '';
  let traits = '';
  for (let i = 0; i < motif.length; i++) {
    const trace = `M${i % w} ${Math.floor(i / w)}h1v1h-1z`;
    if (motif[i] === 'c') defs += trace;
    if (motif[i] === 'x') noires += trace;
  }
  for (let x = 1; x < w; x++) traits += `M${x} 0V${haut}`;
  for (let y = 1; y < haut; y++) traits += `M0 ${y}H${w}`;
  return svg(
    `0 0 ${w} ${haut}`,
    `<rect class="v-fond" width="${w}" height="${haut}"/><path class="v-def" d="${defs}"/><path class="v-noire" d="${noires}"/><path class="v-trait" d="${traits}"/>`,
    'vignette',
  );
}

export function message(texte, { erreur = false, action } = {}) {
  const el = h(`div.message${erreur ? '.erreur' : ''}`, {}, h('span', {}, texte));
  const fermer = () => el.remove();
  if (action) {
    el.append(h('button.lien', { type: 'button', onclick: () => { fermer(); action.faire(); } }, action.nom));
  }
  const zone = document.getElementById('messages');
  zone.append(el);
  while (zone.children.length > 3) zone.firstChild.remove();
  setTimeout(fermer, action || erreur ? 7000 : 4000);
}

/** Boîte de confirmation. Résout à true si l'action est confirmée. */
export function confirmer({ titre, texte, oui, non = 'Annuler', danger = false }) {
  return new Promise((resoudre) => {
    const boite = h('dialog.boite', { 'aria-labelledby': 'boite-titre' },
      h('form', { method: 'dialog' },
        h('h2', { id: 'boite-titre' }, titre),
        h('p', {}, texte),
        h('div.actions', {},
          h('button', { value: '' }, non),
          h(`button.principal${danger ? '.danger' : ''}`, { value: 'oui' }, oui))));
    boite.addEventListener('close', () => {
      boite.remove();
      resoudre(boite.returnValue === 'oui');
    });
    document.body.append(boite);
    boite.showModal();
  });
}

/** Champ mot de passe avec bouton Afficher / Masquer. */
export function champMdp(props) {
  const champ = h('input', { type: 'password', required: true, maxlength: 200, ...props });
  const voir = h('button.discret', { type: 'button', 'aria-controls': props.id, onclick() {
    const cache = champ.type === 'password';
    champ.type = cache ? 'text' : 'password';
    voir.textContent = cache ? 'Masquer' : 'Afficher';
  } }, 'Afficher');
  return { champ, el: h('div.avec-bouton', {}, champ, voir) };
}

export async function copierLien(chemin) {
  const url = location.origin + chemin;
  try {
    await navigator.clipboard.writeText(url);
    message('Lien copié');
  } catch {
    message(`Lien de la grille : ${url}`);
  }
}

export const pluriel = (n, un, plusieurs = `${un}s`) => `${n} ${n > 1 ? plusieurs : un}`;
export const dateCourte = (t) =>
  new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
