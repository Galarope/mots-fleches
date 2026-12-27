import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ouvrirBase } from './base.js';
import { creerApi, SECURITE } from './api.js';

const PUBLIC = fileURLToPath(new URL('../public', import.meta.url));
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

export function creerApp({ dossier, derriereProxy = false }) {
  const db = ouvrirBase(dossier);
  const repondre = creerApi(db);

  async function servirApi(req, res, url) {
    const r = await repondre({
      methode: req.method,
      url,
      entetes: req.headers,
      corps: req,
      https: req.socket.encrypted || (derriereProxy && req.headers['x-forwarded-proto'] === 'https'),
      ip: (derriereProxy && req.headers['x-forwarded-for']?.split(',').at(-1).trim()) || req.socket.remoteAddress,
    });
    res.writeHead(r.statut, r.entetes).end(r.corps);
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
