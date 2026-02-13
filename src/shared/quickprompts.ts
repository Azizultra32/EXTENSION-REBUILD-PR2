import type { QuickPromptPresetId } from './protocol';

export type QuickPromptPresetKind = 'summary' | 'bullets' | 'plain' | 'template';

export type QuickPromptPreset = {
  id: QuickPromptPresetId;
  label: string;
  description?: string;
  kind: QuickPromptPresetKind;
  /** For summary/bullets kinds. Defaults are applied if omitted. */
  maxItems?: number;
  /** For template kind. Use {{input}} as the insertion token. */
  template?: string;
};

function normalizeLines(s: string): string {
  return s.replace(/\r\n/g, '\n').replace(/\s+$/g, '').trim();
}

function splitUnits(text: string): string[] {
  const t = normalizeLines(text);
  if (!t) return [];

  const lines = t.split('\n').map((l) => l.trim()).filter(Boolean);
  if (lines.length > 1) return lines;

  // Fall back to sentence-ish splitting for single-paragraph selections.
  const sentences = t
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  return sentences.length ? sentences : [t];
}

export const DEFAULT_QUICK_PROMPT_PRESETS: QuickPromptPreset[] = [
  {
    id: 'summarize',
    label: 'Summarize',
    description: 'Tight clinical summary',
    kind: 'summary',
    maxItems: 12,
  },
  {
    id: 'extract_problems',
    label: 'Problems',
    description: 'Problem list bullets',
    kind: 'bullets',
    maxItems: 20,
  },
  {
    id: 'extract_meds',
    label: 'Meds',
    description: 'Medication bullets',
    kind: 'bullets',
    maxItems: 25,
  },
  {
    id: 'rewrite_plain',
    label: 'Plain',
    description: 'Rewrite in plain language',
    kind: 'plain',
  },
];

export function findPreset(presets: QuickPromptPreset[], id: QuickPromptPresetId): QuickPromptPreset | undefined {
  return presets.find((p) => p.id === id);
}

export function runQuickPrompt(preset: QuickPromptPreset, input: string): string {
  const label = preset.label?.trim() || 'Quick Prompt';
  const t = normalizeLines(input);

  if (!t) return `${label} (draft)\n`;

  switch (preset.kind) {
    case 'plain': {
      return `${label} (draft)\n${t}`;
    }

    case 'template': {
      const template = (preset.template ?? '').trim();
      if (!template) return `${label} (draft)\n${t}`;

      let out: string;
      if (template.includes('{{input}}')) {
        out = template.split('{{input}}').join(t);
      } else {
        out = `${template}\n\n${t}`;
      }
      return `${label} (draft)\n${out}`;
    }

    case 'summary':
    case 'bullets': {
      const units = splitUnits(t);
      const max = Math.max(1, Math.min(preset.maxItems ?? (preset.kind === 'summary' ? 12 : 25), 80));
      const items = units.slice(0, max);
      return `${label} (draft)\n- ${items.join('\n- ')}`;
    }

    default: {
      const _exhaustive: never = preset.kind;
      return `${label} (draft)\n${t}`;
    }
  }
}
