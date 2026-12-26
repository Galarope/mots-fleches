import { api } from '../api.js';
import { champMdp, h, message } from '../dom.js';

export const prive = true;

export async function creer(app) {
  const actuel = champMdp({ id: 'actuel', autocomplete: 'current-password' });
  const nouveau = champMdp({ id: 'nouveau', autocomplete: 'new-password', minlength: 8 });
  const erreur = h('p.erreur', { role: 'alert' });
  const envoyer = h('button.principal.large', { type: 'submit' }, 'Changer le mot de passe');

  const el = h('form.connexion', {
    async onsubmit(e) {
      e.preventDefault();
      erreur.textContent = '';
      envoyer.disabled = true;
      try {
        await api('POST', '/moi/mdp', { actuel: actuel.champ.value, nouveau: nouveau.champ.value });
        message('Mot de passe changé');
        await app.aller('/mes-grilles');
      } catch (err) {
        erreur.textContent = err.message;
      } finally {
        envoyer.disabled = false;
      }
    },
  },
  h('h1', {}, 'Changer de mot de passe'),
  h('p.intro', {}, 'Vos autres appareils seront déconnectés.'),
  // Indique aux gestionnaires de mots de passe quel compte mettre à jour.
  h('input', { type: 'text', autocomplete: 'username', value: app.moi.pseudo, readonly: true, hidden: true }),
  h('label', { for: 'actuel' }, 'Mot de passe actuel'), actuel.el,
  h('label', { for: 'nouveau' }, 'Nouveau mot de passe'), nouveau.el,
  h('small', {}, '8 caractères au minimum.'),
  erreur, envoyer);

  return { titre: 'Changer de mot de passe', el, pret: () => actuel.champ.focus() };
}
