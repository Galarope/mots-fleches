// npm run importer -- --essai                     contrôle les anciennes grilles sans rien envoyer
// npm run importer -- --pseudo Galarope           les publie sur le site local (lancé par npm start)
// npm run importer -- --pseudo Galarope --url https://…   les publie sur le site en ligne
//
//   <chemin>     archive .zip, dossier ou .xlsx (défaut : « Grille twitch.zip »)
//   --creer      crée le compte s'il n'existe pas encore
//   --remplacer  écrase les grilles du compte qui portent le même titre (sinon elles sont laissées)
//
// Le mot de passe est demandé au clavier, ou lu dans la variable d'environnement MDP.
// Le script passe par l'API du site, il marche donc de la même façon en local et sur Cloudflare.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { controler, nettoyer } from '../public/js/grille.js';
import { dezipper, lireClasseur, titreEtDate } from './classeur.js';

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    url: { type: 'string', default: 'http://localhost:3000' },
    pseudo: { type: 'string' },
    creer: { type: 'boolean' },
    remplacer: { type: 'boolean' },
    essai: { type: 'boolean' },
  },
});

function classeurs(chemin) {
  if (statSync(chemin).isDirectory()) return readdirSync(chemin).flatMap((f) => (f.endsWith('.xlsx') ? classeurs(join(chemin, f)) : []));
  if (chemin.endsWith('.xlsx')) return [[chemin, readFileSync(chemin)]];
  return [...dezipper(readFileSync(chemin))].filter(([n]) => n.endsWith('.xlsx')).map(([n, lire]) => [n, lire()]);
}

/** Toutes les grilles, de la plus ancienne à la plus récente, avec ce qui cloche dans chacune. */
function preparer(chemin) {
  const res = [];
  for (const [fichier, octets] of classeurs(chemin)) {
    const lue = lireClasseur(octets);
    if (!lue) {
      console.log(`Ignoré (aucune grille remplie) : ${fichier}`);
      continue;
    }
    const { titre, date } = titreEtDate(fichier);
    const erreurs = [...lue.problemes];
    let grille = { titre, w: lue.w, h: lue.h, cases: lue.cases };
    let conseils = [];
    try {
      grille = nettoyer(grille);
      const remarques = controler(grille);
      const situer = (r) => (r.case == null ? r.msg : `ligne ${Math.floor(r.case / grille.w) + 1}, colonne ${(r.case % grille.w) + 1} : ${r.msg}`);
      erreurs.push(...remarques.filter((r) => r.niveau === 'erreur').map(situer));
      conseils = remarques.filter((r) => r.niveau === 'conseil').map(situer);
    } catch (e) {
      erreurs.push(e.message);
    }
    res.push({ fichier, date, grille, erreurs, conseils });
  }
  return res.sort((a, b) => a.date - b.date || a.grille.titre.localeCompare(b.grille.titre));
}

function demanderMdp() {
  if (process.env.MDP) return process.env.MDP;
  let muet = false;
  const sortie = new Writable({ write(bloc, _, fini) { if (!muet) process.stdout.write(bloc); fini(); } });
  const saisie = createInterface({ input: process.stdin, output: sortie, terminal: true });
  return new Promise((resoudre) => {
    saisie.question(`Mot de passe de « ${options.pseudo} » : `, (mdp) => {
      saisie.close();
      process.stdout.write('\n');
      resoudre(mdp);
    });
    muet = true;
  });
}

let cookie = '';
async function api(methode, chemin, corps) {
  const reponse = await fetch(new URL(`/api${chemin}`, options.url), {
    method: methode,
    headers: { ...(corps && { 'Content-Type': 'application/json' }), ...(cookie && { Cookie: cookie }) },
    body: corps && JSON.stringify(corps),
  }).catch(() => {
    throw new Error(`Le site ne répond pas à ${options.url} (en local, lancez d’abord « npm start »)`);
  });
  cookie = reponse.headers.get('set-cookie')?.split(';')[0] ?? cookie;
  const resultat = await reponse.json();
  if (!reponse.ok) throw Object.assign(new Error(resultat.erreur), { statut: reponse.status });
  return resultat;
}

async function connecter() {
  const identifiants = { pseudo: options.pseudo, mdp: await demanderMdp() };
  try {
    await api('POST', '/connexion', identifiants);
  } catch (e) {
    if (e.statut !== 401 || !options.creer) throw e;
    await api('POST', '/inscription', identifiants);
    console.log(`Compte « ${options.pseudo} » créé.`);
  }
}

async function importer() {
  const chemin = positionals[0] ?? fileURLToPath(new URL('../Grille twitch.zip', import.meta.url));
  const grilles = preparer(chemin);
  if (!options.essai) {
    if (!options.pseudo) throw new Error('Précisez le compte auteur : --pseudo <pseudo> (ou --essai pour seulement contrôler)');
    await connecter();
  }
  const existantes = new Map(options.essai ? [] : (await api('GET', '/moi/grilles')).creees.map((g) => [g.titre, g.id]));

  for (const { fichier, grille, erreurs, conseils } of grilles) {
    const id = existantes.get(grille.titre);
    let etat = erreurs.length ? 'à corriger' : 'prête';
    if (!options.essai && id && !options.remplacer) etat = 'déjà sur le site, laissée telle quelle';
    else if (!options.essai) {
      const publier = !erreurs.length;
      try {
        await api(id ? 'PUT' : 'POST', id ? `/grilles/${id}` : '/grilles', { grille, publier });
        etat = publier ? 'publiée' : 'enregistrée en brouillon';
      } catch (e) {
        etat = `refusée : ${e.message}`;
        process.exitCode = 1;
      }
    }
    console.log(`\n${grille.titre} (${grille.w} × ${grille.h}, ${fichier}) : ${etat}`);
    for (const m of erreurs) console.log(`  ✗ ${m}`);
    for (const m of conseils) console.log(`  ? ${m}`);
  }
  console.log(`\n${grilles.length} grilles, dont ${grilles.filter((g) => g.erreurs.length).length} à corriger.`);
}

await importer().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
