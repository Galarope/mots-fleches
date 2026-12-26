// La grille des captures d'origine : lettres, puis définitions de chaque case « # ».
const LETTRES = `
#I#A#E#G#L
ANIMALERIE
#EBERLUANT
AGI#DE#TNT
#ASIE#MI#R
XL#NUDISTE
#ENTRER#AS
USER#COUP#
##NOTAIRES
PRE#OST#NI
#ETOC#EBAT
YETI#BRIDE
#RELUI#CES
`.trim().split('\n');

const DEFINITIONS = [
  [['Injustes', 'rd'], ['Un vrai chat Twitch', 'dr']],
  [['Les roux en manque', 'rd'], ['Hôtel palmé', 'd']],
  [['Pas lui', 'rd'], ['Enthousiasme', 'd']],
  [['Pas cher du tout', 'rd'], ['Trompé', 'd']],
  [['Écrits', 'rd'], ['Rivière d’Europe centrale', 'd']],
  [['Stupéfiant', 'r'], ['Manœuvré', 'dr']],
  [['Faible quantité', 'r'], ['Début de chanson', 'd']],
  [['Ça détonne', 'r'], ['Refléter', 'd']],
  [['À l’est de l’Oural', 'r'], ['De grande taille', 'dr']],
  [['C’est la moitié d’un tout', 'r'], ['Cafés légers', 'd']],
  [['Purée à l’apéritif', 'd']],
  [['Difficilement employable', 'r'], ['Jeune femme', 'd']],
  [['Aller à l’intérieur', 'r'], ['Fatiguer', 'dr']],
  [['Un goat', 'r'], ['Unité de recherche', 'd']],
  [['Tarte', 'r'], ['Ça ne vaut rien', 'd']],
  [['Lieux à visiter', 'd']],
  [['Vision bucolique', 'dr']],
  [['Hommes d’actes', 'r'], ['Crier comme le cerf', 'd']],
  [['Bande originale', 'r'], ['Oui de Normand', 'd']],
  [['Dans une négation', 'r'], ['Pour écrire', 'd']],
  [['Roche pointue maritime', 'r'], ['Mystère au Tibet', 'dr']],
  [['Moment chaud', 'r'], ['Aime tout le monde', 'd']],
  [['Limite', 'r']],
  [['Bien réfléchi', 'r']],
  [['Pour désigner des personnes', 'r']],
];

export function grilleExemple() {
  const defs = DEFINITIONS.map((c) => c.map(([t, a]) => ({ t, a })));
  return {
    titre: 'Grille d’exemple',
    w: 10,
    h: 13,
    cases: [...LETTRES.join('')].map((s) => (s === '#' ? { k: 'c', d: defs.shift() } : { k: 'l', s })),
  };
}
