# Mots fléchés

Site pour créer, partager et remplir des grilles de mots fléchés.

## Lancer

Il faut Node.js 24 ou plus récent. Aucune dépendance à installer pour le serveur Node (Wrangler ne sert que pour Cloudflare).

```
npm start          # http://localhost:3000
npm run dev        # redémarre à chaque modification du serveur
npm test
npm run exemple    # publie la grille d'exemple (« npm run exemple supprimer » pour la retirer)
npm run grilles    # liste les grilles ; « npm run grilles supprimer <id> » ou « retirer <id> »
```

## Anciennes grilles

`npm run importer` reprend les grilles faites dans un tableur (`Grille twitch.zip` : un classeur par grille, avec les flèches en emoji). Il passe par l’API, donc fonctionne en local comme en ligne ; le site doit tourner (`npm start`) ou être déployé à jour.

```
npm run importer -- --essai                                   # contrôle les grilles sans rien envoyer
npm run importer -- --pseudo Moi --creer                      # sur le site local, en créant le compte au besoin
npm run importer -- --pseudo Moi --url https://mon-site       # sur le site en ligne
```

Le mot de passe est demandé au clavier. Les grilles incomplètes restent en brouillon. Relancer la commande n’ajoute que ce qui manque ; `--remplacer` écrase les grilles de même titre.

## Réglages (variables d'environnement)

| Variable | Défaut | Rôle |
| --- | --- | --- |
| `PORT` | `3000` | Port d'écoute |
| `DOSSIER_DONNEES` | `./donnees` | Dossier de la base SQLite (à sauvegarder) |
| `DERRIERE_PROXY` | — | `1` derrière un proxy HTTPS (nginx, Caddy…) : cookie sécurisé et vraie adresse IP des visiteurs |

L'hébergeur doit offrir un disque persistant, puisque la base est un fichier.

## Cloudflare Workers

Les fichiers de `public/` sont servis par Cloudflare, et l’API tourne dans un Durable Object qui contient la base SQLite (réglages dans `wrangler.jsonc`).

```
npm install
npm run dev:worker              # essai en local : http://localhost:8787
npx wrangler login              # la première fois
npm run deploy                  # mise en ligne
```

La base en ligne est distincte de la base locale : `npm run grilles` et `npm run exemple` n’agissent pas sur elle. Pour modérer, ouvrir dans le tableau de bord Cloudflare le Durable Object `Base` (instance nommée `principale`) avec Data Studio :

```sql
SELECT id, titre, publie_le FROM grilles;
UPDATE grilles SET publie_le = NULL WHERE id = '…';   -- retirer une grille
DELETE FROM grilles WHERE id = '…';                   -- la supprimer
```

Pour tester l’API sur le Worker local, lancé sur une base vide : `URL_TEST=http://localhost:8787 node --test tests/api.test.js` (syntaxe bash).

## Organisation

- `public/js/grille.js` : modèle de grille et règles, partagé entre le navigateur et le serveur
- `public/js/plateau.js` : affichage de la grille et saisie, commun au jeu et à l'éditeur
- `public/js/vues/` : une page par fichier
- `serveur/api.js` : l’API, commune à Node et à Cloudflare ; `schema.js` : tables ; `comptes.js` : mots de passe et sessions
- `serveur/app.js` et `base.js` : serveur Node ; `worker/index.js` : version Cloudflare

La solution n'est jamais envoyée au navigateur : c'est le serveur qui vérifie, et qui impose le tiers de grille rempli.

« Vérifier » ne donne que le nombre de lettres bien et mal placées. Leur emplacement s'affiche avec un bonus, pendant 10 secondes et 3 fois par grille. Le serveur compte les bonus des joueurs connectés ; sans compte, c'est le navigateur.
