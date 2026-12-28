import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { RunClaim } from '../shared/domain';
import { isBaseModel } from '../shared/models';

export function harnessCommand({ system }: RunClaim) {
  if (!isBaseModel(system)) throw new Error('Unrecognized benchmark configuration');
  const common = ['--model', system.model, '--effort', system.reasoning!];
  return system.interface === 'Codex'
    ? { bin: 'codex', args: ['exec', ...common, '--json', '--ephemeral', '--skip-git-repo-check',
        '--ignore-user-config', '-c', 'project_doc_max_bytes=0', '--sandbox', 'read-only', '--web-search', 'disabled', '--no-read-memories',
        '--no-subagents', '--disable', 'apps', '--disable', 'shell_tool', '--disable', 'unified_exec', '-'] }
    : { bin: 'claude', args: ['--print', ...common, '--output-format', 'json', '--safe-mode',
        '--strict-mcp-config', '--tools', '', '--no-session-persistence'] };
}

// Extract just the final assistant message. Never record CLI logs, errors or tool-assisted runs.
export function finalMessage(bin: string, output: string): string {
  let message: unknown;
  if (bin === 'claude') {
    const result = JSON.parse(output);
    if (result.type !== 'result' || result.is_error || result.subtype !== 'success') throw new Error('Claude Code did not complete');
    message = result.result;
  } else {
    let completed = false;
    for (const line of output.split('\n').filter(Boolean)) {
      const event = JSON.parse(line);
      if (event.type === 'turn.failed') throw new Error('Codex did not complete');
      if (event.type === 'turn.completed') completed = true;
      if (event.type === 'item.completed') {
        if (event.item.type === 'agent_message') message = event.item.text;
        else if (!['reasoning', 'todo_list'].includes(event.item.type)) throw new Error('Unexpected tool activity in Codex');
      }
    }
    if (!completed) throw new Error('Incomplete Codex stream');
  }
  if (typeof message !== 'string' || !message.trim()) throw new Error('No final answer returned');
  return message;
}

export async function generate(claim: RunClaim) {
  const { bin, args } = harnessCommand(claim);
  const cwd = await mkdtemp(join(tmpdir(), 'parlibench-'));
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('PARLIBENCH_') &&
    !['PIN_PEPPER','GEMINI_API_KEY','CLOUDFLARE_API_TOKEN'].includes(k)));
  try {
    const stdout = await new Promise<string>((resolve, reject) => {
      const child = execFile(bin, args, { cwd, env: env as NodeJS.ProcessEnv, timeout: 15 * 60_000, maxBuffer: 8_000_000 }, (error, output) => {
        if (error) reject(new Error(`${bin} failed (${error.signal || error.code}). Check installation, login and model access.`));
        else resolve(output);
      });
      child.stdin!.on('error', reject);
      child.stdin!.end(claim.rendered_prompt);
    });
    return finalMessage(bin, stdout);
  } finally { await rm(cwd, { recursive: true, force: true }); }
}
