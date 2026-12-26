import { h } from '../dom.js';

export async function creer() {
  return {
    titre: 'Crédits',
    el: h('section.texte', {},
      h('h1', {}, 'Crédits'),
      h('dl.credits', {},
        h('dt', {}, h('a', { href: 'https://ggbot.itch.io/qaz-font', rel: 'noopener' }, 'Qaz')),
        h('dd', {}, 'Police des titres, par GGBotNet (itch.io). ',
          h('a', { href: '/fonts/Qaz-LICENSE.txt' }, 'Licence SIL Open Font 1.1'), '.'),
        h('dt', {}, h('a', { href: 'https://ggbot.itch.io/lambda-font', rel: 'noopener' }, 'Lambda')),
        h('dd', {}, 'Police des grilles, par GGBotNet (itch.io). ',
          h('a', { href: '/fonts/Lambda-LICENSE.txt' }, 'Licence SIL Open Font 1.1'), '.'),
        h('dt', {}, 'Icônes, flèches et logo'),
        h('dd', {}, 'Dessinés pour ce site.'),
        h('dt', {}, 'Grilles'),
        h('dd', {}, 'Créées par les membres. Le nom de l’auteur figure sur chaque grille.'))),
  };
}
