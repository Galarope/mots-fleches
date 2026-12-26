import { api } from '../api.js';
import { champMdp, h } from '../dom.js';

export async function creer(app) {
  const params = new URLSearchParams(location.search);
  // Seulement une adresse du site, jamais « //ailleurs ».
  const suite = /^\/(?![/\\])/.test(params.get('suite') ?? '') ? params.get('suite') : '/';
  let inscription = params.has('inscription');

  const erreur = h('p.erreur', { role: 'alert' });
  const pseudo = h('input', { id: 'pseudo', name: 'username', autocomplete: 'username', required: true, maxlength: 20, autocapitalize: 'none', spellcheck: 'false' });
  const { champ: mdp, el: zoneMdp } = champMdp({ id: 'mdp', name: 'password' });
  const aide = h('small');
  const titre = h('h1');
  const intro = h('p.intro');
  const envoyer = h('button.principal.large', { type: 'submit' });
  const question = h('span');
  const bascule = h('button.lien', { type: 'button', onclick: () => { inscription = !inscription; maj(); pseudo.focus(); } });

  function maj() {
    titre.textContent = inscription ? 'Créer un compte' : 'Se connecter';
    intro.textContent = inscription
      ? 'Un pseudo et un mot de passe suffisent.'
      : 'Pour poster vos grilles et retrouver celles que vous avez remplies.';
    envoyer.textContent = titre.textContent;
    question.textContent = inscription ? 'Déjà un compte ? ' : 'Pas encore de compte ? ';
    bascule.textContent = inscription ? 'Se connecter' : 'Créer un compte';
    aide.textContent = inscription
      ? '8 caractères au minimum. Notez-le bien : sans adresse e-mail, il ne peut pas être récupéré.'
      : '';
    mdp.autocomplete = inscription ? 'new-password' : 'current-password';
    mdp.minLength = inscription ? 8 : 0;
    erreur.textContent = '';
  }
  maj();

  const formulaire = h('form.connexion', {
    async onsubmit(e) {
      e.preventDefault();
      erreur.textContent = '';
      envoyer.disabled = true;
      try {
        const { moi } = await api('POST', inscription ? '/inscription' : '/connexion', { pseudo: pseudo.value, mdp: mdp.value });
        app.definirMoi(moi);
        await app.aller(suite, { remplace: true });
      } catch (err) {
        erreur.textContent = err.message;
      } finally {
        envoyer.disabled = false;
      }
    },
  },
  titre, intro,
  h('label', { for: 'pseudo' }, 'Pseudo'), pseudo,
  h('label', { for: 'mdp' }, 'Mot de passe'), zoneMdp, aide,
  erreur, envoyer,
  h('p', {}, question, bascule));

  return { titre: 'Connexion', el: formulaire, pret: () => pseudo.focus() };
}
