import { parseArgs } from 'node:util';
import { readFile } from 'node:fs/promises';
import { fillQueue, parliTopic, parliWriters, roster, type RequestApi } from './runner';
import type { SystemInfo } from '../shared/domain';
import type { AdminOptions } from '../shared/admin';

async function main() {
  const { values } = parseArgs({ options: {
    model: { type: 'string', multiple: true }, parli: { type: 'string', multiple: true },
    writers: { type: 'string' }, informal: { type: 'boolean' }, limit: { type: 'string' }, run: { type: 'boolean' }, sync: { type: 'boolean' },
  } });
  const limit = Number(values.limit ?? 100);
  if (!Number.isSafeInteger(limit) || limit < 1 || (values.sync && values.run)) throw new Error('Use a positive --limit and choose either --sync or --run.');
  const requested = values.model || [];
  if (values.writers !== undefined) {
    const { supported, skipped } = parliWriters(JSON.parse(await readFile(values.writers, 'utf8')));
    if (skipped.length) console.warn('No harness for these writers, skipping:', skipped.join(', '));
    requested.push(...supported);
  }
  const topics = await Promise.all((values.parli || []).map(async file =>
    parliTopic(JSON.parse(await readFile(file, 'utf8')), values.informal ? 'Informal' : 'Serious')));
  const base = new URL(process.env.PARLIBENCH_API || 'http://127.0.0.1:8787/api');
  if (base.protocol !== 'https:' && !(base.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(base.hostname))) {
    throw new Error('Use HTTPS for remote APIs');
  }
  let token = process.env.PARLIBENCH_TOKEN;
  const api: RequestApi = async <T>(path: string, body?: unknown) => {
    const response = await fetch(base.href.replace(/\/$/, '') + path, {
      method: body === undefined ? 'GET' : 'POST', redirect: 'error', signal: AbortSignal.timeout(60_000),
      headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
      body: JSON.stringify(body),
    });
    const data = await response.json() as T & { error?: string };
    if (!response.ok) throw new Error(`${path} (${response.status}) ${data.error}`);
    return data;
  };
  const username = process.env.PARLIBENCH_USER, pin = process.env.PARLIBENCH_PIN;
  const login = !token && !!username && !!pin;
  if (login) token = (await api<{token: string}>('/auth/login', { username, pin })).token;
  try {
    const options = token ? await api<AdminOptions>('/admin/options') : null;
    const { models, additions } = roster(token ? await api<SystemInfo[]>('/systems') : [], requested);
    const unique = [...new Map(topics.map(t => [t.id, t])).values()];
    const missing = unique.filter(t => !options?.topics.some(o => o.motion.trim().replace(/\s+/g, ' ').toLowerCase() === t.motion.toLowerCase()));
    console.log(options ? `Target: ${base.origin} · ${options.topics.filter(t => t.active).length} active motions` : 'Offline preview of defaults');
    for (const s of models) console.log(`${s.model} · ${s.interface} · ${s.reasoning}`);
    for (const t of missing) console.log(`Add ${t.category} motion: ${t.motion}`);
    if (!values.run && !values.sync) return console.log('Preview only. Use --sync to register or --run to register and fill uncovered slots.');
    if (!token) throw new Error('Set PARLIBENCH_USER and PARLIBENCH_PIN or PARLIBENCH_TOKEN for an administrator.');
    if (additions.length || missing.length) await api('/admin/import', { systems: additions, topics: missing });
    console.log(`Added ${additions.length} models and ${missing.length} motions.`);
    if (values.run) {
      const saved = await fillQueue(api, models, limit);
      console.log(`Saved ${saved} responses. ${saved === limit ? 'Limit reached.' : 'No remaining executable slots for the selected models.'}`);
    }
  } finally { if (login) await api('/auth/logout', {}); }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
