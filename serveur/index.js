import { fileURLToPath } from 'node:url';
import { creerApp } from './app.js';

const port = Number(process.env.PORT) || 3000;
const dossier = process.env.DOSSIER_DONNEES || fileURLToPath(new URL('../donnees', import.meta.url));

creerApp({ dossier, derriereProxy: process.env.DERRIERE_PROXY === '1' }).listen(port, () => {
  console.log(`Mots fléchés : http://localhost:${port}`);
});
