import { randomUUID, timingSafeEqual } from 'node:crypto';
import { del, get, list, put } from '@vercel/blob';

// El catálogo se guarda como una versión nueva en cada cambio (catalog/<fecha>-<id>.json) y se
// lee la más reciente. Sobrescribir un mismo archivo de Blob no sirve: la CDN puede dar la copia
// anterior hasta 60 s, y dos cambios seguidos se pisaban.
// CATALOG_PATH permite probar el panel en local con otro catálogo sin tocar el de producción.
const CATALOG_PATH = process.env.CATALOG_PATH || 'catalog.json';
const PREFIX = `${CATALOG_PATH.replace(/\.json$/, '')}/`;
const KEEP = 20; // versiones anteriores que se conservan

async function versions() {
  const found = [];
  let cursor;
  do {
    const page = await list({ prefix: PREFIX, cursor, limit: 1000 });
    found.push(...page.blobs);
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return found.sort((a, b) => a.pathname.localeCompare(b.pathname));
}

export async function readCatalog() {
  const all = await versions();
  const latest = all.at(-1);
  if (latest) {
    const res = await fetch(latest.url, { cache: 'no-store' });
    if (!res.ok) throw new Error(`No se pudo leer el catálogo (${res.status})`);
    return res.json();
  }
  // Sin versiones todavía: el catálogo antiguo, de un solo archivo
  const result = await get(CATALOG_PATH, { access: 'public', useCache: false });
  if (!result || result.statusCode !== 200) return { models: [] };
  return JSON.parse(await new Response(result.stream).text());
}

export async function writeCatalog(catalog) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  await put(`${PREFIX}${stamp}-${randomUUID().slice(0, 8)}.json`, JSON.stringify(catalog), {
    access: 'public',
    contentType: 'application/json',
    addRandomSuffix: false,
    cacheControlMaxAge: 31536000, // cada versión es inmutable
  });
  const old = (await versions()).slice(0, -(KEEP + 1)).map((b) => b.url);
  if (old.length) await del(old).catch((err) => console.error(err));
}

export function isAuthorized(password) {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected || typeof password !== 'string') return false;
  const a = Buffer.from(password);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}
