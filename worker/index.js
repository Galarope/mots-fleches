// Point d'entrée Cloudflare. Les fichiers de public/ sont servis par Cloudflare (voir wrangler.jsonc) ;
// l'API s'exécute dans un Durable Object unique, qui porte la base SQLite.
import { DurableObject } from 'cloudflare:workers';
import { creerApi } from '../serveur/api.js';
import { SCHEMA } from '../serveur/schema.js';

// Donne au stockage SQL de Cloudflare la même forme que node:sqlite.
function adapter(sql) {
  return {
    prepare(requete) {
      const executer = (...valeurs) => {
        // Cloudflare ne connaît que les « ? » : les paramètres nommés sont traduits.
        if (valeurs.length !== 1 || valeurs[0] === null || typeof valeurs[0] !== 'object') {
          return sql.exec(requete, ...valeurs).toArray();
        }
        const liste = [];
        const texte = requete.replace(/:(\w+)/g, (_, nom) => {
          liste.push(valeurs[0][nom]);
          return '?';
        });
        return sql.exec(texte, ...liste).toArray();
      };
      return { get: (...v) => executer(...v)[0], all: executer, run: (...v) => void executer(...v) };
    },
  };
}

export class Base extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.storage.sql.exec(SCHEMA);
    this.repondre = creerApi(adapter(ctx.storage.sql));
  }

  async fetch(request) {
    const url = new URL(request.url);
    const r = await this.repondre({
      methode: request.method,
      url,
      entetes: Object.fromEntries(request.headers),
      corps: request.body,
      https: url.protocol === 'https:',
      ip: request.headers.get('cf-connecting-ip') ?? '',
    });
    delete r.entetes.Connection;
    return new Response(r.corps, { status: r.statut, headers: r.entetes });
  }
}

export default {
  fetch(request, env) {
    if (!new URL(request.url).pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    const base = env.BASE.get(env.BASE.idFromName('principale'), { locationHint: 'weur' });
    return base.fetch(request);
  },
};
