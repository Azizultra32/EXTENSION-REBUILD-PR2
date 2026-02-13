import { DEFAULT_QUICK_PROMPT_PRESETS, type QuickPromptPreset, type QuickPromptPresetKind } from './quickprompts';
import { getLocal, setLocal, STORAGE_KEYS } from './storage';

function isKind(v: unknown): v is QuickPromptPresetKind {
  return v === 'summary' || v === 'bullets' || v === 'plain' || v === 'template';
}

function sanitizePresets(raw: unknown): QuickPromptPreset[] {
  if (!Array.isArray(raw)) return [];

  const seen = new Set<string>();
  const out: QuickPromptPreset[] = [];

  for (const x of raw) {
    if (!x || typeof x !== 'object') continue;
    const p = x as Partial<QuickPromptPreset> & Record<string, unknown>;

    const id = typeof p.id === 'string' ? p.id.trim() : '';
    const label = typeof p.label === 'string' ? p.label.trim() : '';
    const kind = p.kind;

    if (!id || !label || !isKind(kind)) continue;
    if (seen.has(id)) continue;
    seen.add(id);

    const description = typeof p.description === 'string' ? p.description.trim() : undefined;

    const maxItems =
      typeof p.maxItems === 'number' && Number.isFinite(p.maxItems)
        ? Math.max(1, Math.min(Math.floor(p.maxItems), 80))
        : undefined;

    const template = typeof p.template === 'string' ? p.template : undefined;

    out.push({
      id,
      label,
      description,
      kind,
      ...(maxItems ? { maxItems } : {}),
      ...(template ? { template } : {}),
    });
  }

  return out;
}

export async function loadQuickPromptPresets(): Promise<QuickPromptPreset[]> {
  const raw = await getLocal<unknown>(STORAGE_KEYS.quickPromptPresets, []);
  const presets = sanitizePresets(raw);
  if (presets.length) return presets;

  await setLocal(STORAGE_KEYS.quickPromptPresets, DEFAULT_QUICK_PROMPT_PRESETS);
  return DEFAULT_QUICK_PROMPT_PRESETS;
}

export async function saveQuickPromptPresets(next: QuickPromptPreset[]): Promise<void> {
  // Persist already-sanitized data; sanitize anyway to avoid accidentally storing functions.
  await setLocal(STORAGE_KEYS.quickPromptPresets, sanitizePresets(next));
}

export function createQuickPromptPresetId(): string {
  try {
    if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
      return `qp_${(crypto as Crypto).randomUUID()}`;
    }
  } catch {
    // ignore
  }
  return `qp_${Date.now()}_${Math.random().toString(16).slice(2)}`;
}

export function makeBlankQuickPromptPreset(): QuickPromptPreset {
  return {
    id: createQuickPromptPresetId(),
    label: 'New preset',
    description: '',
    kind: 'template',
    template: 'Instruction:\n\n{{input}}',
    maxItems: 12,
  };
}
