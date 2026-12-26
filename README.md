# Mots fléchés

Site pour créer, partager et remplir des grilles de mots fléchés.

## Lancer

Il faut Node.js 24 ou plus récent. Aucune dépendance à installer.

```
npm start          # http://localhost:3000
npm run dev        # redémarre à chaque modification du serveur
npm test
npm run exemple    # publie la grille d'exemple (« npm run exemple supprimer » pour la retirer)
npm run grilles    # liste les grilles ; « npm run grilles supprimer <id> » ou « retirer <id> »
```

## Réglages (variables d'environnement)

| Variable | Défaut | Rôle |
| --- | --- | --- |
| `PORT` | `3000` | Port d'écoute |
| `DOSSIER_DONNEES` | `./donnees` | Dossier de la base SQLite (à sauvegarder) |
| `DERRIERE_PROXY` | — | `1` derrière un proxy HTTPS (nginx, Caddy…) : cookie sécurisé et vraie adresse IP des visiteurs |

L'hébergeur doit offrir un disque persistant, puisque la base est un fichier.

## Organisation

- `public/js/grille.js` : modèle de grille et règles, partagé entre le navigateur et le serveur
- `public/js/plateau.js` : affichage de la grille et saisie, commun au jeu et à l'éditeur
- `public/js/vues/` : une page par fichier
- `serveur/app.js` : API et fichiers statiques ; `base.js` : tables ; `comptes.js` : mots de passe et sessions

La solution n'est jamais envoyée au navigateur : c'est le serveur qui vérifie, et qui impose le tiers de grille rempli.

« Vérifier » ne donne que le nombre de lettres bien et mal placées. Leur emplacement s'affiche avec un bonus, pendant 10 secondes et 3 fois par grille. Le serveur compte les bonus des joueurs connectés ; sans compte, c'est le navigateur.
