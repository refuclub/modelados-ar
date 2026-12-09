// Sustituye el menú por las esculturas de models/escultura*.glb (+ .usdz) en Vercel Blob.
// Uso: vercel env pull .env.local … && node --env-file=.env.local scripts/publicar_esculturas.mjs
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { put } from '@vercel/blob';
import { readCatalog, writeCatalog } from '../lib/catalog.js';

const dir = new URL('../models/', import.meta.url);
const files = (await readdir(dir)).filter((f) => /^escultura\d+-.+\.glb$/.test(f)).sort();
const models = [];
for (const glb of files) {
  const n = glb.match(/^escultura(\d+)/)[1];
  const up = async (f, type) =>
    (await put(`models/${f}`, await readFile(new URL(f, dir)), { access: 'public', contentType: type, addRandomSuffix: true })).url;
  const url = await up(glb, 'model/gltf-binary');
  const iosUrl = await up(glb.replace(/\.glb$/, '.usdz'), 'model/vnd.usdz+zip');
  models.push({ id: randomUUID(), name: `escultura ${n}`, url, iosUrl, visible: true, createdAt: new Date().toISOString() });
  console.log('subido', glb);
}
const before = await readCatalog();
console.log('antes:', before.models.map((m) => m.name).join(', '));
await writeCatalog({ ...before, models });
console.log('ahora:', models.map((m) => m.name).join(', '));
