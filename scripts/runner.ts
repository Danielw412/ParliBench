import { z } from 'zod';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import type { RunBoard, RunClaim, SystemInfo } from '../shared/domain';
import { baseModel, defaultModels, isBaseModel } from '../shared/models';
import { generate } from './harness';

export type RequestApi = <T>(path: string, body?: unknown) => Promise<T>;

export function parliTopic(input: unknown, category: 'Serious' | 'Informal') {
  // Round, Run and fixture.json share only the motion. Nothing else crosses the boundary.
  const value = (input as { motion?: unknown } | null)?.motion;
  if (typeof value !== 'string' || !value.trim() || value.length > 400) throw new Error('Expected a Parli motion (1–400 characters)');
  const motion = value.trim().replace(/\s+/g, ' ');
  const id = 'parli-' + createHash('sha256').update(motion.toLowerCase()).digest('hex').slice(0, 24);
  return { id, motion, category, metadata_json: '{"source":"parli-stack"}' };
}

export function parliWriters(input: unknown) {
  const side = z.object({ writers: z.array(z.object({ model: z.string() })) });
  const { gov, opp } = z.object({ gov: side, opp: side }).parse(input);
  const ids = [...new Set([...gov.writers, ...opp.writers].map(w => w.model))];
  const supported = ids.filter(id => /^(gpt|claude)-/.test(id));
  if (!supported.length) throw new Error('No Codex or Claude Code writers in this Parli setup');
  return { supported, skipped: ids.filter(id => !supported.includes(id)) };
}

export function roster(existing: SystemInfo[], requested: string[]) {
  const registered = existing.filter(s => s.baseline);
  const ids = requested.length ? requested : registered.length ? registered.filter(s => s.active).map(s => s.model) : defaultModels;
  const models = [...new Set(ids)].map(id => {
    const model = baseModel(id);
    const saved = existing.find(s => s.id === model.id);
    if (saved && (!isBaseModel(saved) || !saved.active)) throw new Error(`${id} is inactive or has a conflicting registration`);
    return saved || model;
  });
  return { models, additions: models.filter(m => !existing.some(s => s.id === m.id)) };
}

export async function fillQueue(api: RequestApi, models: SystemInfo[], limit: number, execute = generate) {
  const queue = [...models];
  let saved = 0;
  while (queue.length && saved < limit) {
    const model = queue.shift()!;
    const { recommendation: plan } = await api<RunBoard>(`/admin/next-run?uncovered=1&system=${model.id}`);
    if (!plan) continue;
    const { system_id, topic_id, task, government_source_response_id, opposition_source_response_id } = plan;
    const claim = await api<RunClaim>('/admin/runs', {
      system_id, topic_id, task, government_source_response_id, opposition_source_response_id, uncovered: true,
    });
    if (!/^[a-zA-Z0-9-]{1,80}$/.test(claim.claim_id)) throw new Error('Invalid claim ID');
    const path = `/admin/runs/${claim.claim_id}`;
    console.log(`${model.model} · ${task} · ${topic_id} · ${claim.claim_id}`);
    const start = Date.now();
    let raw: string;
    try {
      if (claim.system_id !== model.id || claim.system.id !== model.id || !isBaseModel(claim.system)) throw new Error('Claim does not match requested model');
      raw = await execute(claim);
    } catch (error) {
      await api(path + '/release', {});
      throw error;
    }
    const payload = {
      prompt: claim.rendered_prompt, raw_output: raw, display_output: raw,
      generated_at: new Date().toISOString(), duration_ms: Date.now() - start, context_id: randomUUID(),
      interface: model.interface, reasoning: model.reasoning, configuration: model.configuration,
    };
    try {
      await api(path + '/response', payload);
    } catch (error) {
      // A lost acknowledgement may mean the record committed. Never regenerate on an uncertain write.
      const file = `.bench-pending/${claim.claim_id}.json`;
      await mkdir('.bench-pending', { recursive: true, mode: 0o700 });
      await writeFile(file, JSON.stringify(payload, null, 2), { mode: 0o600, flag: 'wx' });
      console.error(`Check Run history before recovering the answer from ${file}.`);
      throw error;
    }
    saved++;
    queue.push(model);
  }
  return saved;
}
