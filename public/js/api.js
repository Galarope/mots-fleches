export class ErreurApi extends Error {
  constructor(message, statut, donnees) {
    super(message);
    this.statut = statut;
    this.donnees = donnees;
  }
}

export async function api(methode, chemin, corps, options = {}) {
  let r;
  try {
    r = await fetch(`/api${chemin}`, {
      method: methode,
      headers: corps && { 'Content-Type': 'application/json' },
      body: corps && JSON.stringify(corps),
      ...options,
    });
  } catch {
    throw new ErreurApi('Connexion au serveur impossible. Vérifiez votre réseau.', 0);
  }
  const donnees = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErreurApi(donnees.erreur ?? 'Une erreur est survenue', r.status, donnees);
  return donnees;
}

// Progression gardée dans le navigateur pour jouer sans compte.
const CLE = 'partie:';
export const local = {
  lire(id) {
    try {
      return JSON.parse(localStorage.getItem(CLE + id));
    } catch {
      return null;
    }
  },
  ecrire(id, partie) {
    try {
      localStorage.setItem(CLE + id, JSON.stringify(partie));
      return true;
    } catch {
      return false;
    }
  },
  effacer(id) {
    try {
      localStorage.removeItem(CLE + id);
    } catch { /* rien à effacer */ }
  },
};
