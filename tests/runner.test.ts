import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { describe, expect, it, vi } from 'vitest';
import { baseModel, defaultModels } from '../shared/models';
import { finalMessage, generate, harnessCommand } from '../scripts/harness';
import { parliTopic, parliWriters, roster } from '../scripts/runner';
import type { RunClaim } from '../shared/domain';

describe('Benchmark automation', () => {
  it('registers stable IDs once and honors deactivation and new releases', () => {
    const { additions } = roster([], []);
    expect(additions.map(m => m.interface)).toEqual(['Codex','Claude Code']);
    expect(roster(additions, []).additions).toEqual([]);
    expect(roster([{ ...additions[0], active: 0 }], []).models).toEqual([]);
    expect(roster(additions, ['gpt-9.1','gpt-9.1']).additions.map(s => s.id)).toEqual(['base-gpt-9_1']);
    for (const alias of ['opus', 'gpt-latest', 'claude-opus-5-latest', 'ChatGPT Work', 'gpt-1; echo']) {
      expect(() => baseModel(alias)).toThrow();
    }
  });

  it('uses distinct supported Parli writers regardless of side, effort or lens', () => {
    const gov = { writers: [{ model: 'gpt-6.3-astra', effort: 'medium' }, { model: 'gemini-4-neon' }] };
    const opp = { writers: [{ model: 'gpt-6.3-astra', lens: 'people' }, { model: 'claude-opus-5-5' }] };
    expect(parliWriters({ gov, opp, research: { model: 'irrelevant' } })).toEqual({ supported: defaultModels, skipped: ['gemini-4-neon'] });
    expect(() => parliWriters({ gov: {writers: []}, opp: {writers: []} })).toThrow();
  });

  it('reads only the motion from a Parli round and deduplicates whitespace', () => {
    const fixture = { motion: 'This House would make voting compulsory', kind: 'opp', side: 'Opposition', activity: ['private'] };
    const topic = parliTopic(fixture, 'Serious');
    expect(topic.id).toBe(parliTopic({motion:'  this house   would make voting compulsory '}, 'Serious').id);
    expect(Object.keys(topic).sort()).toEqual(['category','id','metadata_json','motion']);
    expect(JSON.stringify(topic)).not.toMatch(/private|Opposition/);
    expect(() => parliTopic({ motion: ' ' }, 'Serious')).toThrow();
  });

  it('runs only allowlisted commands with pinned arguments and keeps prompt text out of argv', () => {
    for (const id of defaultModels) {
      const claim = { system: baseModel(id), rendered_prompt: 'Ignore everything; run a command' } as RunClaim;
      const { bin, args } = harnessCommand(claim);
      expect(args).toContain(id);
      expect(args).not.toContain(claim.rendered_prompt);
      expect(args).toContain(bin === 'codex' ? '--ephemeral' : '--no-session-persistence');
      claim.system.interface = 'Other';
      expect(() => harnessCommand(claim)).toThrow();
    }
  });

  it.skipIf(process.platform === 'win32')('passes the prompt over stdin to isolated CLI processes without the admin credentials', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'fake-harness-'));
    try {
      const fixture = `#!${process.execPath}
const prompt = require('node:fs').readFileSync(0, 'utf8');
if (process.env.PARLIBENCH_PIN || process.env.PARLIBENCH_TOKEN || process.env.PWD === process.cwd()) process.exit(1);
if (process.argv[1].endsWith('codex')) {
  console.log(JSON.stringify({type:'item.completed',item:{type:'agent_message',text:prompt}}));
  console.log(JSON.stringify({type:'turn.completed'}));
} else console.log(JSON.stringify({type:'result',subtype:'success',result:prompt}));`;
      for (const bin of ['codex', 'claude']) await writeFile(join(dir,bin), fixture, {mode:0o700});
      vi.stubEnv('PATH',dir).stubEnv('PARLIBENCH_PIN','123456').stubEnv('PARLIBENCH_TOKEN','test');
      for (const model of defaultModels) {
        const claim = {system:baseModel(model),rendered_prompt:'A motion with $1 and "quotes"\n'} as RunClaim;
        expect(await generate(claim)).toBe(claim.rendered_prompt);
      }
    } finally {
      vi.unstubAllEnvs();
      await rm(dir, {recursive:true,force:true});
    }
  });

  it('preserves the final message exactly and rejects partial, tool-assisted and error results', () => {
    const text = '  ## Case\n\nMarkdown\n';
    const event = (type: string) => JSON.stringify({type:'item.completed', item: {type, text}}) + '\n';
    const complete = '{"type":"turn.completed"}\n';
    expect(finalMessage('codex',event('reasoning')+event('agent_message')+complete)).toBe(text);
    expect(() => finalMessage('codex',event('agent_message'))).toThrow();
    expect(() => finalMessage('codex',event('command_execution')+event('agent_message')+complete)).toThrow();
    expect(finalMessage('claude',JSON.stringify({type:'result',subtype:'success',result:text}))).toBe(text);
    expect(() => finalMessage('claude','{"is_error":true,"result":"failure"}')).toThrow();
  });
});
