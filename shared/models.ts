import type { SystemInfo } from './domain';

// Pinned releases from parli-dashboard's writer lineup. Never follow a moving CLI alias.
const starters = {
  'gpt-6.3-astra': 'GPT-6.3 Astra',
  'claude-opus-5-5': 'Claude Opus 5.5',
};
export const defaultModels = Object.keys(starters);
export const presets: Record<string, string> = {
  ...starters,
  'claude-sonnet-5-5': 'Claude Sonnet 5.5',
};

export function baseModel(model: string): SystemInfo {
  if (!/^(gpt|claude)-[a-z0-9]+(?:[.-][a-z0-9]+)*$/.test(model) ||
      !/\d/.test(model) || model.includes('latest') || model.length > 74) {
    throw new Error('Enter a versioned gpt- or claude- model ID.');
  }
  const codex = model.startsWith('gpt-');
  return {
    id: 'base-' + model.replaceAll('.', '_'), model, display_name: presets[model] || model,
    provider: codex ? 'OpenAI' : 'Anthropic', interface: codex ? 'Codex' : 'Claude Code',
    reasoning: 'high', configuration: 'Fresh context, no tools', active: 1, baseline: 1,
  };
}

export function isBaseModel(s: SystemInfo): boolean {
  try {
    const expected = baseModel(s.model);
    return s.baseline === 1 && s.id === expected.id && s.provider === expected.provider &&
      s.interface === expected.interface && s.reasoning === expected.reasoning && s.configuration === expected.configuration;
  } catch { return false; }
}
