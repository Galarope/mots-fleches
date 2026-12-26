import { createServer } from 'node:http';
import { randomInt } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ouvrirBase } from './base.js';
import * as comptes from './comptes.js';
import {
  compterLettres, compterRemplies, controler, MAX_BONUS, motif, nettoyer, nettoyerReponses, seuilVerification,
} from '../public/js/grille.js';

const PUBLIC = fileURLToPath(new URL('../public', import.meta.url));
const PAR_PAGE = 24;
const TAILLE_MAX = 256 * 1024;
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};
const SECURITE = {
  'Content-Security-Policy':
    "default-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
};

const refus = (statut, message, plus) => Object.assign(new Error(message), { statut, plus });
const sansAccents = (t) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const nouvelId = () => {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  return Array.from({ length: 9 }, () => alphabet[randomInt(alphabet.length)]).join('');
};

export function creerApp({ dossier, derriereProxy = false }) {
  const db = ouvrirBase(dossier);
  const echecs = comptes.limiteur(10, 15 * 60 * 1000);
  const inscriptions = comptes.limiteur(20, 60 * 60 * 1000);
  // Comparaison factice pour que « pseudo inconnu » prenne autant de temps que « mauvais mot de passe ».
  const leurre = comptes.hacher('leurre');

  // --- Requêtes ---------------------------------------------------------

  const SELECTION = `
    SELECT g.id, g.titre, g.w, g.h, g.motif, g.publie_le, g.modifie_le, g.auteur_id, u.pseudo AS auteur,
           p.reponses, p.terminee_le, p.bonus
    FROM grilles g
    JOIN utilisateurs u ON u.id = g.auteur_id
    LEFT JOIN parties p ON p.grille_id = g.id AND p.utilisateur_id = :moi`;

  const partie = (l) => {
    if (l.reponses == null) return null;
    const reponses = nettoyerReponses(l.reponses, l.motif);
    return { reponses, remplies: compterRemplies(reponses), terminee: l.terminee_le != null, bonus: l.bonus };
  };

  const resume = (l) => {
    const p = partie(l);
    return {
      id: l.id, titre: l.titre, w: l.w, h: l.h, motif: l.motif, auteur: l.auteur,
      publieLe: l.publie_le, modifieLe: l.modifie_le,
      total: compterLettres(l.motif),
      partie: p && { remplies: p.remplies, terminee: p.terminee },
    };
  };

  const exigerCompte = (ctx) => {
    if (!ctx.moi) throw refus(401, 'Connectez-vous pour continuer');
    return ctx.moi;
  };

  const grillePubliee = (id) => {
    const l = db.prepare('SELECT * FROM grilles WHERE id = ? AND publie_le IS NOT NULL').get(id);
    if (!l) throw refus(404, 'Cette grille n’existe pas ou n’est plus publiée');
    return l;
  };

  const maGrille = (ctx, id) => {
    const moi = exigerCompte(ctx);
    const l = db.prepare('SELECT * FROM grilles WHERE id = ? AND auteur_id = ?').get(id, moi.id);
    if (!l) throw refus(404, 'Grille introuvable parmi les vôtres');
    return l;
  };

  // Le nombre de bonus utilisés ne redescend jamais, même en recommençant la grille.
  const enregistrerPartie = (moi, id, reponses, { terminee = false, bonus = 0 } = {}) => {
    const t = Date.now();
    db.prepare(
      `INSERT INTO parties (utilisateur_id, grille_id, reponses, modifie_le, terminee_le, bonus)
       VALUES (:u, :g, :r, :t, :fin, :bonus)
       ON CONFLICT DO UPDATE SET reponses = :r, modifie_le = :t, terminee_le = COALESCE(terminee_le, :fin),
         bonus = MAX(bonus, :bonus)`,
    ).run({ u: moi.id, g: id, r: reponses, t, fin: terminee ? t : null, bonus });
  };

  const corriger = (ctx, id) => {
    const l = grillePubliee(id);
    const reponses = nettoyerReponses(ctx.corps.reponses, l.motif);
    const total = compterLettres(l.motif);
    const remplies = compterRemplies(reponses);
    if (remplies < seuilVerification(total)) {
      throw refus(422, 'Remplissez au moins un tiers de la grille avant de vérifier');
    }
    const fausses = JSON.parse(l.cases).flatMap((c, i) => (reponses[i] !== '.' && reponses[i] !== c.s ? [i] : []));
    return { reponses, total, remplies, fausses };
  };

  const preparerGrille = (corps, moi) => {
    const g = nettoyer(corps.grille);
    if (corps.publier) {
      const erreurs = controler(g).filter((x) => x.niveau === 'erreur');
      if (erreurs.length) throw refus(422, 'La grille n’est pas encore prête à être publiée', { erreurs });
    }
    return {
      titre: g.titre, w: g.w, h: g.h, cases: JSON.stringify(g.cases), motif: motif(g),
      recherche: sansAccents(`${g.titre} ${moi.pseudo}`),
    };
  };

  const exigerMdpValide = (mdp) => {
    if (mdp.length < 8 || mdp.length > 200) throw refus(400, 'Le mot de passe doit faire entre 8 et 200 caractères');
  };

  const ouvrirSession = (ctx, u) => {
    const { jeton, duree } = comptes.creerSession(db, u.id);
    ctx.cookie(jeton, duree);
    return { pseudo: u.pseudo };
  };

  // --- Routes -----------------------------------------------------------

  const routes = [
    ['GET', /^\/api\/moi$/, (ctx) => ({ moi: ctx.moi && { pseudo: ctx.moi.pseudo } })],

    ['POST', /^\/api\/inscription$/, async (ctx) => {
      const pseudo = String(ctx.corps.pseudo ?? '').normalize('NFC').trim();
      const mdp = String(ctx.corps.mdp ?? '');
      if (!/^[\p{L}\p{N}_.-]{3,20}$/u.test(pseudo)) {
        throw refus(400, 'Le pseudo doit faire 3 à 20 caractères : lettres, chiffres, point, tiret ou _');
      }
      exigerMdpValide(mdp);
      if (inscriptions.bloque(ctx.ip)) throw refus(429, 'Trop de comptes créés depuis cette connexion. Réessayez plus tard');
      const hache = await comptes.hacher(mdp);
      const { changes, lastInsertRowid } = db
        .prepare('INSERT INTO utilisateurs (pseudo, cle, mdp, cree_le) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING')
        .run(pseudo, comptes.clePseudo(pseudo), hache, Date.now());
      if (!changes) throw refus(409, 'Ce pseudo est déjà pris');
      inscriptions.noter(ctx.ip);
      return { moi: ouvrirSession(ctx, { id: lastInsertRowid, pseudo }) };
    }],

    ['POST', /^\/api\/connexion$/, async (ctx) => {
      const cle = comptes.clePseudo(String(ctx.corps.pseudo ?? '').trim()).slice(0, 40);
      const mdp = String(ctx.corps.mdp ?? '').slice(0, 200);
      const essai = `${ctx.ip} ${cle}`;
      if (echecs.bloque(essai)) throw refus(429, 'Trop de tentatives. Réessayez dans quelques minutes');
      const u = db.prepare('SELECT * FROM utilisateurs WHERE cle = ?').get(cle);
      const bon = await comptes.verifierMdp(mdp, u?.mdp ?? (await leurre));
      if (!u || !bon) {
        echecs.noter(essai);
        throw refus(401, 'Pseudo ou mot de passe incorrect');
      }
      echecs.oublier(essai);
      if (comptes.aRenforcer(u.mdp)) {
        // Seulement si le mot de passe n'a pas été changé pendant le calcul.
        db.prepare('UPDATE utilisateurs SET mdp = ? WHERE id = ? AND mdp = ?').run(await comptes.hacher(mdp), u.id, u.mdp);
      }
      return { moi: ouvrirSession(ctx, u) };
    }],

    ['POST', /^\/api\/moi\/mdp$/, async (ctx) => {
      const moi = exigerCompte(ctx);
      const actuel = String(ctx.corps.actuel ?? '').slice(0, 200);
      const nouveau = String(ctx.corps.nouveau ?? '');
      exigerMdpValide(nouveau);
      const essai = `mdp ${moi.id}`;
      if (echecs.bloque(essai)) throw refus(429, 'Trop de tentatives. Réessayez dans quelques minutes');
      const { mdp } = db.prepare('SELECT mdp FROM utilisateurs WHERE id = ?').get(moi.id);
      if (!(await comptes.verifierMdp(actuel, mdp))) {
        echecs.noter(essai);
        throw refus(403, 'Le mot de passe actuel est incorrect');
      }
      echecs.oublier(essai);
      db.prepare('UPDATE utilisateurs SET mdp = ? WHERE id = ?').run(await comptes.hacher(nouveau), moi.id);
      // Déconnecte tous les appareils, puis rouvre une session sur celui-ci.
      comptes.fermerToutesSessions(db, moi.id);
      ouvrirSession(ctx, moi);
      return {};
    }],

    ['POST', /^\/api\/deconnexion$/, (ctx) => {
      comptes.fermerSession(db, ctx.jeton);
      ctx.cookie('', 0);
      return {};
    }],

    ['GET', /^\/api\/grilles$/, (ctx) => {
      const q = sansAccents(ctx.url.searchParams.get('q') ?? '').trim().slice(0, 60);
      const depuis = Math.max(0, Number.parseInt(ctx.url.searchParams.get('depuis'), 10) || 0);
      const lignes = db
        .prepare(
          `${SELECTION} WHERE g.publie_le IS NOT NULL AND g.recherche LIKE :q ESCAPE '\\'
           ORDER BY g.publie_le DESC, g.id LIMIT ${PAR_PAGE + 1} OFFSET :depuis`,
        )
        .all({ moi: ctx.moi?.id ?? 0, q: `%${q.replace(/[\\%_]/g, '\\$&')}%`, depuis });
      return { grilles: lignes.slice(0, PAR_PAGE).map(resume), suite: lignes.length > PAR_PAGE };
    }],

    // Grille à remplir : la solution n'est jamais envoyée au navigateur.
    ['GET', /^\/api\/grilles\/(\w+)$/, (ctx, id) => {
      grillePubliee(id);
      const l = db.prepare(`${SELECTION} WHERE g.id = :id`).get({ moi: ctx.moi?.id ?? 0, id });
      const { cases } = db.prepare('SELECT cases FROM grilles WHERE id = ?').get(id);
      return {
        ...resume(l),
        aMoi: ctx.moi?.id === l.auteur_id,
        partie: partie(l),
        cases: JSON.parse(cases).map((c) => (c.k === 'l' ? { k: 'l' } : c)),
      };
    }],

    // Donne seulement le nombre d'erreurs : leur emplacement coûte un bonus.
    ['POST', /^\/api\/grilles\/(\w+)\/verifier$/, (ctx, id) => {
      const { reponses, total, remplies, fausses } = corriger(ctx, id);
      const terminee = remplies === total && !fausses.length;
      if (ctx.moi) enregistrerPartie(ctx.moi, id, reponses, { terminee });
      return { justes: remplies - fausses.length, remplies, total, terminee };
    }],

    // Sans compte, c'est le navigateur qui compte les bonus, comme il garde la progression.
    ['POST', /^\/api\/grilles\/(\w+)\/bonus$/, (ctx, id) => {
      const { reponses, fausses } = corriger(ctx, id);
      if (!ctx.moi) return { fausses };
      const deja = db.prepare('SELECT bonus FROM parties WHERE utilisateur_id = ? AND grille_id = ?').get(ctx.moi.id, id)?.bonus ?? 0;
      if (deja >= MAX_BONUS) throw refus(403, 'Vous avez utilisé tous vos bonus sur cette grille', { bonus: deja });
      const bonus = deja + (fausses.length ? 1 : 0); // rien à montrer : le bonus n'est pas perdu
      enregistrerPartie(ctx.moi, id, reponses, { bonus });
      return { fausses, bonus };
    }],

    ['PUT', /^\/api\/grilles\/(\w+)\/partie$/, (ctx, id) => {
      const moi = exigerCompte(ctx);
      // Bonus déjà utilisés sans compte, quand la partie rejoint le compte.
      const bonus = Math.min(MAX_BONUS, Math.max(0, Math.trunc(Number(ctx.corps.bonus)) || 0));
      enregistrerPartie(moi, id, nettoyerReponses(ctx.corps.reponses, grillePubliee(id).motif), { bonus });
      return {};
    }],

    ['GET', /^\/api\/moi\/grilles$/, (ctx) => {
      const moi = exigerCompte(ctx).id;
      return {
        creees: db.prepare(`${SELECTION} WHERE g.auteur_id = :moi ORDER BY g.modifie_le DESC`).all({ moi }).map(resume),
        jouees: db
          .prepare(`${SELECTION} WHERE p.grille_id IS NOT NULL AND g.publie_le IS NOT NULL ORDER BY p.modifie_le DESC`)
          .all({ moi })
          .map(resume)
          .filter((g) => g.partie.terminee || g.partie.remplies),
      };
    }],

    ['POST', /^\/api\/grilles$/, (ctx) => {
      const moi = exigerCompte(ctx);
      const g = preparerGrille(ctx.corps, moi);
      const id = nouvelId();
      const t = Date.now();
      db.prepare(
        `INSERT INTO grilles VALUES (:id, :moi, :titre, :w, :h, :cases, :motif, :recherche, :t, :publie)`,
      ).run({ ...g, id, moi: moi.id, t, publie: ctx.corps.publier ? t : null });
      return { id, publiee: Boolean(ctx.corps.publier) };
    }],

    ['GET', /^\/api\/grilles\/(\w+)\/edition$/, (ctx, id) => {
      const l = maGrille(ctx, id);
      return {
        id, publiee: l.publie_le != null,
        grille: { titre: l.titre, w: l.w, h: l.h, cases: JSON.parse(l.cases) },
      };
    }],

    ['PUT', /^\/api\/grilles\/(\w+)$/, (ctx, id) => {
      const ancienne = maGrille(ctx, id);
      const g = preparerGrille(ctx.corps, ctx.moi);
      const t = Date.now();
      db.prepare(
        `UPDATE grilles SET titre = :titre, w = :w, h = :h, cases = :cases, motif = :motif,
           recherche = :recherche, modifie_le = :t, publie_le = :publie WHERE id = :id`,
      ).run({ ...g, id, t, publie: ctx.corps.publier ? (ancienne.publie_le ?? t) : null });
      return { id, publiee: Boolean(ctx.corps.publier) };
    }],

    ['DELETE', /^\/api\/grilles\/(\w+)$/, (ctx, id) => {
      maGrille(ctx, id);
      db.prepare('DELETE FROM grilles WHERE id = ?').run(id);
      return {};
    }],
  ];

  // --- HTTP -------------------------------------------------------------

  async function lireCorps(req) {
    if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) throw refus(415, 'Format non pris en charge');
    const morceaux = [];
    let taille = 0;
    for await (const m of req) {
      taille += m.length;
      if (taille > TAILLE_MAX) throw refus(413, 'Requête trop volumineuse');
      morceaux.push(m);
    }
    try {
      const corps = JSON.parse(Buffer.concat(morceaux).toString('utf8'));
      if (corps && typeof corps === 'object') return corps;
    } catch { /* refusé ci-dessous */ }
    throw refus(400, 'Requête illisible');
  }

  async function servirApi(req, res, url) {
    const entetes = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...SECURITE };
    try {
      const possibles = routes.map(([m, r, f]) => [m, url.pathname.match(r), f]).filter(([, r]) => r);
      const route = possibles.find(([m]) => m === req.method);
      if (!route) throw refus(possibles.length ? 405 : 404, 'Adresse inconnue');

      // Les requêtes qui modifient des données doivent venir du site lui-même.
      if (req.method !== 'GET' && !['same-origin', undefined].includes(req.headers['sec-fetch-site'])) {
        throw refus(403, 'Requête refusée');
      }
      const https = req.socket.encrypted || (derriereProxy && req.headers['x-forwarded-proto'] === 'https');
      const jeton = /(?:^|;\s*)session=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1];
      const ctx = {
        url, jeton,
        moi: comptes.lireSession(db, jeton),
        ip: (derriereProxy && req.headers['x-forwarded-for']?.split(',').at(-1).trim()) || req.socket.remoteAddress,
        corps: ['POST', 'PUT'].includes(req.method) ? await lireCorps(req) : {},
        cookie(valeur, duree) {
          entetes['Set-Cookie'] =
            `session=${valeur}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${duree}${https ? '; Secure' : ''}`;
        },
      };
      const resultat = await route[2](ctx, ...route[1].slice(1));
      res.writeHead(200, entetes).end(JSON.stringify(resultat));
    } catch (e) {
      if (!e.statut) console.error(e);
      if (e.statut === 413) entetes.Connection = 'close';
      res
        .writeHead(e.statut ?? 500, entetes)
        .end(JSON.stringify({ erreur: e.statut ? e.message : 'Le serveur a rencontré un problème', ...e.plus }));
    }
  }

  async function servirFichier(req, res, url) {
    if (!['GET', 'HEAD'].includes(req.method)) return res.writeHead(405, SECURITE).end();
    let chemin;
    try {
      chemin = normalize(join(PUBLIC, decodeURIComponent(url.pathname)));
    } catch {
      return res.writeHead(400, SECURITE).end();
    }
    // Une adresse sans extension est une page de l'application.
    if (!extname(chemin)) chemin = join(PUBLIC, 'index.html');
    if (!chemin.startsWith(PUBLIC + sep) || !TYPES[extname(chemin)]) return res.writeHead(404, SECURITE).end();
    try {
      const { mtimeMs, size } = await stat(chemin);
      const etag = `"${Math.round(mtimeMs).toString(36)}-${size.toString(36)}"`;
      const entetes = { ...SECURITE, 'Content-Type': TYPES[extname(chemin)], 'Cache-Control': 'no-cache', ETag: etag };
      if (req.headers['if-none-match'] === etag) return res.writeHead(304, entetes).end();
      const contenu = await readFile(chemin);
      res.writeHead(200, { ...entetes, 'Content-Length': contenu.length }).end(req.method === 'HEAD' ? undefined : contenu);
    } catch {
      res.writeHead(404, SECURITE).end();
    }
  }

  const serveur = createServer((req, res) => {
    if (!URL.canParse(req.url, 'http://local')) return res.writeHead(400).end();
    const url = new URL(req.url, 'http://local');
    return url.pathname.startsWith('/api/') ? servirApi(req, res, url) : servirFichier(req, res, url);
  });
  serveur.on('close', () => db.close());
  return serveur;
}
