import { afterAll, beforeAll, expect, it } from 'vitest';
import { Miniflare, Response, convertV4MiniflareOptions } from 'miniflare';
import { build } from 'esbuild';
import { readFile, readdir } from 'node:fs/promises';
import { baseModel, defaultModels } from '../shared/models';

const origin = 'https://benchmarks.dwng.dev';
let mf: Miniflare;
let db: D1Database;
beforeAll(async () => {
  const bundle = await build({ entryPoints: ['worker/index.ts'], bundle: true, loader: { '.txt': 'text' },
    write: false, format: 'esm', platform: 'browser', target: 'es2022' });
  mf = new Miniflare(convertV4MiniflareOptions({
    modules: true, script: bundle.outputFiles[0].text, compatibilityDate: '2026-09-11',
    compatibilityFlags: ['nodejs_compat'], d1Databases: ['DB'],
    bindings: { ALLOWED_ORIGINS: origin, ENVIRONMENT: 'test' },
    serviceBindings: { ASSETS: request => {
      const path = new URL(request.url).pathname;
      return new Response(path, { status: ['/index.html', '/assets/app.js', '/favicon.svg'].includes(path) ? 200 : 404 });
    } },
  }));
  db = await mf.getD1Database('DB') as unknown as D1Database;
  for (const file of (await readdir('migrations')).filter(f => f.endsWith('.sql')).sort()) {
    if (file.startsWith('0007_')) {
      await db.prepare("INSERT INTO systems(id,display_name,provider,model,interface) VALUES('old','Web','Example','v1','Chat')").run();
    }
    const sql = (await readFile('migrations/' + file, 'utf8')).replace(/^--.*$/gm, '');
    await db.batch(sql.split(/;\s*(?=(?:CREATE|INSERT|PRAGMA|ALTER|UPDATE|DROP)\b|$)/i).filter(s => s.trim()).map(s => db.prepare(s)));
  }
});
afterAll(async () => { await mf?.dispose(); });

it('upgrades a populated database without reclassifying old records', async () => {
  const current = await db.prepare('SELECT * FROM current_systems').all();
  expect(current.results).toHaveLength(2);
  expect(current.results).toEqual(expect.arrayContaining(defaultModels.map(baseModel)));
  expect(await db.prepare("SELECT baseline FROM systems WHERE id='old'").first('baseline')).toBe(0);
  expect((await db.prepare('PRAGMA foreign_key_check').all()).results).toEqual([]);
});

it('keeps the app, static resources and fallback inside the debate path', async () => {
  for (const path of ['/debate', '/debate/', '/debate/admin?section=runs', '/debate/profile/alice']) {
    expect(await (await mf.dispatchFetch(origin + path)).text()).toBe('/index.html');
  }
  for (const path of ['/assets/app.js', '/favicon.svg']) {
    expect(await (await mf.dispatchFetch(origin + '/debate' + path)).text()).toBe(path);
  }
  for (const path of ['/debate/assets/missing.js', '/debates', '/admin', '/assets/app.js']) {
    expect((await mf.dispatchFetch(origin + path)).status).toBe(404);
  }
  expect((await mf.dispatchFetch(origin + '/debate/admin', { method: 'POST' })).status).toBe(405);
});

it('keeps the API, query filters and access controls intact under the prefix', async () => {
  for (const prefix of ['/api', '/debate/api']) {
    const health = await mf.dispatchFetch(origin + prefix + '/health');
    expect(await health.json()).toMatchObject({ status: 'ok' });
  }
  const api = origin + '/debate/api';
  const old = await mf.dispatchFetch(api + '/leaderboard?scope=archive');
  expect(await old.json()).toMatchObject({ rows: [{ id: 'old' }] });
  expect((await mf.dispatchFetch(api + '/admin/options')).status).toBe(401);
  expect((await mf.dispatchFetch(api + '/missing')).headers.get('content-type')).toContain('application/json');
  const preflight = (value: string) => mf.dispatchFetch(api + '/auth/login', { method: 'OPTIONS', headers: { Origin: value } });
  expect((await preflight(origin)).headers.get('access-control-allow-origin')).toBe(origin);
  expect((await preflight('https://danielw412.github.io')).status).toBe(403);
});
