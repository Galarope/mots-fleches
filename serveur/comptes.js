import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);
const DUREE_SESSION = 90 * 24 * 3600 * 1000;
// Coût recommandé par l'OWASP, dans sa variante à 32 Mo de mémoire par calcul.
// Il est écrit dans chaque hachage : on peut l'augmenter ici sans bloquer les comptes existants.
const COUT = '15,8,3'; // log2(N), r, p
const COUT_ORIGINE = '15,8,1'; // premiers comptes, enregistrés sans leur coût

const calculer = (mdp, sel, cout) => {
  const [n, r, p] = cout.split(',').map(Number);
  return scryptAsync(mdp.normalize('NFC'), sel, 32, { N: 2 ** n, r, p, maxmem: 256 * 2 ** n * r });
};
const decouper = (hache) => {
  const parties = hache.split(':');
  return parties.length === 2 ? [COUT_ORIGINE, ...parties] : parties;
};

export async function hacher(mdp) {
  const sel = randomBytes(16);
  const cle = await calculer(mdp, sel, COUT);
  return `${COUT}:${sel.toString('base64')}:${cle.toString('base64')}`;
}

export async function verifierMdp(mdp, hache) {
  const [cout, sel, cle] = decouper(hache);
  return timingSafeEqual(await calculer(mdp, Buffer.from(sel, 'base64'), cout), Buffer.from(cle, 'base64'));
}

export const aRenforcer = (hache) => decouper(hache)[0] !== COUT;

export const clePseudo = (pseudo) => pseudo.normalize('NFC').toLowerCase();

// La base ne contient que l'empreinte du jeton : une fuite ne donne pas accès aux sessions.
const empreinte = (jeton) => createHash('sha256').update(jeton).digest('hex');

export function creerSession(db, utilisateurId) {
  const jeton = randomBytes(32).toString('base64url');
  db.prepare('DELETE FROM sessions WHERE expire_le < ?').run(Date.now());
  db.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(empreinte(jeton), utilisateurId, Date.now() + DUREE_SESSION);
  return { jeton, duree: DUREE_SESSION / 1000 };
}

export function lireSession(db, jeton) {
  if (!jeton) return null;
  return (
    db
      .prepare(
        `SELECT u.id, u.pseudo FROM sessions s JOIN utilisateurs u ON u.id = s.utilisateur_id
         WHERE s.jeton = ? AND s.expire_le > ?`,
      )
      .get(empreinte(jeton), Date.now()) ?? null
  );
}

export function fermerSession(db, jeton) {
  if (jeton) db.prepare('DELETE FROM sessions WHERE jeton = ?').run(empreinte(jeton));
}

export function fermerToutesSessions(db, utilisateurId) {
  db.prepare('DELETE FROM sessions WHERE utilisateur_id = ?').run(utilisateurId);
}

/** Limiteur en mémoire : `max` tentatives par fenêtre de `duree` ms. */
export function limiteur(max, duree) {
  const essais = new Map();
  return {
    bloque(cle) {
      const e = essais.get(cle);
      return Boolean(e && e.fin > Date.now() && e.n >= max);
    },
    noter(cle) {
      const t = Date.now();
      if (essais.size > 5000) for (const [k, e] of essais) if (e.fin <= t) essais.delete(k);
      const e = essais.get(cle);
      if (e && e.fin > t) e.n++;
      else essais.set(cle, { n: 1, fin: t + duree });
    },
    oublier: (cle) => essais.delete(cle),
  };
}
