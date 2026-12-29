// Lit les anciennes grilles faites dans un tableur (.xlsx) et les traduit au format du site.
//
// Dans ces classeurs, une case qui contient du texte est une définition (une ligne et une flèche
// emoji par définition), une case d'une lettre est une réponse, « _ » ou une lettre sur fond noir
// est une case noire, et « # » marque le bord de la grille. Une feuille sert à jouer (sans les
// lettres), l'autre donne les réponses : c'est celle qui est lue.
import { inflateRawSync } from 'node:zlib';
import { normaliser } from '../public/js/grille.js';

const FLECHES = { '➡': 'r', '⬇': 'd', '⤵': 'rd', '↳': 'dr', '↱': 'ur', '⬐': 'ld', '⬆': 'u', '⬅': 'l' };

/** Contenu d'une archive zip (un .xlsx en est une) : nom → fonction qui rend les octets. */
export function dezipper(octets) {
  let fin = octets.length - 22;
  while (fin >= 0 && octets.readUInt32LE(fin) !== 0x06054b50) fin--;
  if (fin < 0) throw new Error('Ce fichier n’est pas une archive zip');
  const fichiers = new Map();
  let p = octets.readUInt32LE(fin + 16);
  for (let n = octets.readUInt16LE(fin + 10); n > 0; n--) {
    const compresse = octets.readUInt16LE(p + 10) !== 0;
    const taille = octets.readUInt32LE(p + 20);
    const longueurNom = octets.readUInt16LE(p + 28);
    const local = octets.readUInt32LE(p + 42);
    const nom = octets.toString('utf8', p + 46, p + 46 + longueurNom);
    const debut = local + 30 + octets.readUInt16LE(local + 26) + octets.readUInt16LE(local + 28);
    const donnees = octets.subarray(debut, debut + taille);
    fichiers.set(nom, () => (compresse ? inflateRawSync(donnees) : donnees));
    p += 46 + longueurNom + octets.readUInt16LE(p + 30) + octets.readUInt16LE(p + 32);
  }
  return fichiers;
}

const decoder = (s) =>
  s.replace(/&#(x?)([0-9a-f]+);/gi, (_, hexa, n) => String.fromCodePoint(Number.parseInt(n, hexa ? 16 : 10)))
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const textes = (xml) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => decoder(m[1])).join('');
const colonne = (lettres) => [...lettres].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0) - 1;

/** Cellules remplies de chaque feuille : { x, y, texte, noir }. */
function feuilles(octets) {
  const zip = dezipper(octets);
  const lire = (nom) => zip.get(nom)?.().toString('utf8') ?? '';
  const partages = [...lire('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textes(m[1]));
  const styles = lire('xl/styles.xml');
  const fonds = [...styles.match(/<fills[\s\S]*?<\/fills>/)[0].matchAll(/<fill>[\s\S]*?<\/fill>/g)]
    .map((m) => /fgColor rgb="FF000000"/.test(m[0]));
  const noirs = [...styles.match(/<cellXfs[\s\S]*?<\/cellXfs>/)[0].matchAll(/<xf [^>]*?fillId="(\d+)"/g)]
    .map((m) => fonds[Number(m[1])]);

  return [...zip.keys()].filter((n) => /^xl\/worksheets\/[^/]+\.xml$/.test(n)).sort().map((nom) => {
    const cellules = [];
    for (const [, col, ligne, attributs, contenu] of lire(nom).matchAll(/<c r="([A-Z]+)(\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      if (!contenu) continue;
      const type = attributs.match(/t="(\w+)"/)?.[1];
      const valeur = contenu.match(/<v>([\s\S]*?)<\/v>/)?.[1] ?? '';
      const texte = type === 's' ? partages[Number(valeur)] : type === 'inlineStr' ? textes(contenu) : decoder(valeur);
      if (!texte?.trim() || texte.trim() === '#') continue;
      cellules.push({
        x: colonne(col), y: Number(ligne) - 1, texte: texte.trim(),
        noir: Boolean(noirs[Number(attributs.match(/s="(\d+)"/)?.[1] ?? 0)]),
      });
    }
    return cellules;
  });
}

/** « Belle île ⤵️\nDans la poêle ⬇️ » → [{ t: 'Belle île', a: 'rd' }, { t: 'Dans la poêle', a: 'd' }] */
function definitions(texte, signaler) {
  // Découpage sur les flèches : texte, flèche, texte, flèche…, reste.
  const bouts = texte.replace(/\uFE0F/g, '').split(new RegExp(`([${Object.keys(FLECHES).join('')}])`, 'u'));
  const res = [];
  for (let n = 0; n + 1 < bouts.length; n += 2) res.push({ t: bouts[n].replace(/\s+/g, ' ').trim(), a: FLECHES[bouts[n + 1]] });
  if (!res.length || bouts.at(-1).trim()) signaler(`texte sans flèche : « ${texte.replace(/\s+/g, ' ')} »`);
  return res;
}

/** La grille des réponses d'un classeur, ou null s'il ne contient aucune grille remplie. */
export function lireClasseur(octets) {
  const lettres = (cellules) => cellules.filter((c) => !c.noir && c.texte.length === 1).length;
  const reponses = feuilles(octets).sort((a, b) => lettres(b) - lettres(a))[0];
  if (!reponses || lettres(reponses) < 10) return null;

  const w = Math.max(...reponses.map((c) => c.x)) + 1;
  const h = Math.max(...reponses.map((c) => c.y)) + 1;
  const cases = Array.from({ length: w * h }, () => ({ k: 'l', s: '' }));
  const problemes = [];
  for (const { x, y, texte, noir } of reponses) {
    const signaler = (m) => problemes.push(`ligne ${y + 1}, colonne ${x + 1} : ${m}`);
    let c;
    if (texte.length > 1) c = { k: 'c', d: definitions(texte, signaler) };
    else if (noir || texte === '_') c = { k: 'x' };
    else {
      c = { k: 'l', s: normaliser(texte) };
      if (c.s.length !== 1) signaler(`« ${texte} » n’est pas une lettre`);
    }
    cases[y * w + x] = c;
  }
  return { w, h, cases, problemes };
}

/** « Twitch 29_08.xlsx » → titre et date, pour publier les grilles dans l'ordre. */
export function titreEtDate(fichier) {
  const nom = fichier.replace(/^.*[\\/]|\.xlsx$/gi, '');
  const mois = nom.match(/(?<!\d)(\d{2})_(\d{4})(?!\d)/); // « 08_2026 »
  if (mois) return { titre: `Grille Twitch ${mois[1]}/${mois[2]}`, date: Date.UTC(mois[2], mois[1] - 1) };
  const jour = nom.match(/(\d{2})_?(\d{2})_?(\d{4})?/); // « 29_08 », « 26092026 »
  if (!jour) return { titre: nom.replace(/twi(t)?ch?/i, 'Twitch'), date: 0 };
  const [, j, m, annee] = jour;
  return { titre: `Grille Twitch du ${j}/${m}`, date: Date.UTC(annee ?? 2026, m - 1, j) };
}
