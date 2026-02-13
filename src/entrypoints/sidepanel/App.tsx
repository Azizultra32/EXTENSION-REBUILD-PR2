import { useEffect, useMemo, useState } from 'react';
import { getLocal, onLocalChange, setLocal, STORAGE_KEYS } from '../../shared/storage';
import type { CommandRunLogEntry, QuickPromptResultMessage } from '../../shared/protocol';
import { loadQuickPromptPresets, makeBlankQuickPromptPreset, saveQuickPromptPresets } from '../../shared/quickpromptStore';
import type { QuickPromptPreset, QuickPromptPresetKind } from '../../shared/quickprompts';

const KIND_LABEL: Record<QuickPromptPresetKind, string> = {
  summary: 'Summary',
  bullets: 'Bullets',
  plain: 'Plain',
  template: 'Template',
};

type EditingState = {
  mode: 'new' | 'edit';
  draft: QuickPromptPreset;
};

function clonePreset(p: QuickPromptPreset): QuickPromptPreset {
  return {
    id: p.id,
    label: p.label,
    description: p.description ?? '',
    kind: p.kind,
    maxItems: p.maxItems,
    template: p.template ?? '',
  };
}

function validateDraft(draft: QuickPromptPreset): string | null {
  if (!draft.label.trim()) return 'Preset label is required';
  if (!draft.id.trim()) return 'Preset id is required';
  if (draft.kind === 'template' && !draft.template?.trim()) return 'Template is required for Template kind';
  return null;
}

export default function App() {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [quick, setQuick] = useState<QuickPromptResultMessage | null>(null);
  const [runs, setRuns] = useState<CommandRunLogEntry[]>([]);

  const [presets, setPresets] = useState<QuickPromptPreset[]>([]);
  const [editing, setEditing] = useState<EditingState | null>(null);

  useEffect(() => {
    let alive = true;

    getLocal<string>(STORAGE_KEYS.minidocText, '')
      .then((t) => {
        if (!alive) return;
        setText(t);
      })
      .catch((e) => {
        if (!alive) return;
        setError(e instanceof Error ? e.message : String(e));
      });

    getLocal<QuickPromptResultMessage | null>(STORAGE_KEYS.quickPromptLast, null)
      .then((q) => {
        if (!alive) return;
        setQuick(q);
      })
      .catch((e) => {
        if (!alive) return;
        setError(e instanceof Error ? e.message : String(e));
      });

    loadQuickPromptPresets()
      .then((p) => {
        if (!alive) return;
        setPresets(p);
      })
      .catch((e) => {
        if (!alive) return;
        setError(e instanceof Error ? e.message : String(e));
      });

    getLocal<CommandRunLogEntry[]>(STORAGE_KEYS.commandRuns, [])
      .then((r) => {
        if (!alive) return;
        setRuns(r);
      })
      .catch((e) => {
        if (!alive) return;
        setError(e instanceof Error ? e.message : String(e));
      });

    const unsubText = onLocalChange<string>(STORAGE_KEYS.minidocText, (next) => setText(next ?? ''));
    const unsubQuick = onLocalChange<QuickPromptResultMessage | null>(STORAGE_KEYS.quickPromptLast, (next) =>
      setQuick(next ?? null),
    );
    const unsubRuns = onLocalChange<CommandRunLogEntry[]>(STORAGE_KEYS.commandRuns, (next) => setRuns(next ?? []));
    const unsubPresets = onLocalChange<unknown>(STORAGE_KEYS.quickPromptPresets, () => {
      loadQuickPromptPresets().then(setPresets).catch(() => {});
    });

    const onMsg = (msg: unknown) => {
      const m = msg as Partial<QuickPromptResultMessage>;
      if (m?.type === 'QUICK_PROMPT_RESULT') {
        setQuick(m as QuickPromptResultMessage);
      }
    };

    chrome.runtime.onMessage.addListener(onMsg);

    return () => {
      alive = false;
      unsubText();
      unsubQuick();
      unsubPresets();
      unsubRuns();
      chrome.runtime.onMessage.removeListener(onMsg);
    };
  }, []);

  const quickMeta = useMemo(() => {
    if (!quick) return null;
    const when = new Date(quick.at).toLocaleString();
    const url = quick.context?.url;
    const title = quick.context?.title;
    return { when, url, title };
  }, [quick]);

  async function saveMiniDoc(next: string) {
    setText(next);
    setError(null);

    try {
      await setLocal(STORAGE_KEYS.minidocText, next);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function pingBg() {
    try {
      const resp = (await chrome.runtime.sendMessage({ type: 'PING' })) as { ok: boolean; error?: string };
      if (!resp?.ok) throw new Error(resp?.error ?? 'Ping failed');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function copyQuickToClipboard() {
    if (!quick) return;
    try {
      await navigator.clipboard.writeText(quick.output);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  function startNewPreset() {
    setError(null);
    setEditing({ mode: 'new', draft: makeBlankQuickPromptPreset() });
  }

  function startEditPreset(preset: QuickPromptPreset) {
    setError(null);
    setEditing({ mode: 'edit', draft: clonePreset(preset) });
  }

  function cancelEdit() {
    setEditing(null);
  }

  async function persistPresets(next: QuickPromptPreset[]) {
    setPresets(next);
    await saveQuickPromptPresets(next);
  }

  async function savePresetDraft() {
    if (!editing) return;
    const draft = clonePreset(editing.draft);
    const validation = validateDraft(draft);
    if (validation) {
      setError(validation);
      return;
    }

    try {
      if (editing.mode === 'new') {
        if (presets.some((p) => p.id === draft.id)) {
          setError('Preset id collision. Create again.');
          return;
        }
        await persistPresets([...presets, draft]);
      } else {
        const next = presets.map((p) => (p.id === draft.id ? draft : p));
        await persistPresets(next);
      }
      setEditing(null);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function deletePreset(id: string) {
    setError(null);
    const p = presets.find((x) => x.id === id);
    if (!p) return;

    if (presets.length <= 1) {
      setError('You must keep at least one preset.');
      return;
    }

    const ok = confirm(`Delete preset “${p.label}”?`);
    if (!ok) return;

    try {
      const next = presets.filter((x) => x.id !== id);
      await persistPresets(next);
      if (editing?.draft.id === id) setEditing(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <div className="sp-root">
      <header className="sp-header">
        <div className="sp-title">AssistMD</div>
        <div className="sp-actions">
          <button className="btn" onClick={() => void pingBg()}>
            Ping BG
          </button>
        </div>
      </header>

      <section className="sp-section">
        <div className="section-header">
          <div className="label">Quick Prompt Presets</div>
          <div className="sp-actions">
            <button className="btn" onClick={() => startNewPreset()}>
              New
            </button>
          </div>
        </div>

        <div className="preset-list">
          {presets.map((p) => {
            const active = editing?.draft.id === p.id;
            return (
              <div key={p.id} className={`preset-row ${active ? 'active' : ''}`}>
                <button className="preset-main" onClick={() => startEditPreset(p)} title="Edit preset">
                  <div className="preset-label">{p.label}</div>
                  <div className="pill">{KIND_LABEL[p.kind]}</div>
                </button>
                <div className="preset-actions">
                  <button className="btn small" onClick={() => startEditPreset(p)}>
                    Edit
                  </button>
                  <button className="btn small danger" onClick={() => void deletePreset(p.id)}>
                    Del
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {editing ? (
          <div className="card">
            <div className="label" style={{ marginBottom: 4 }}>
              {editing.mode === 'new' ? 'Create preset' : 'Edit preset'}
            </div>

            <div className="form-row">
              <div className="field">
                <div className="hint">Label</div>
                <input
                  className="input"
                  value={editing.draft.label}
                  onChange={(e) => setEditing({ ...editing, draft: { ...editing.draft, label: e.target.value } })}
                  placeholder="e.g., Discharge summary → bullets"
                />
              </div>

              <div className="field" style={{ width: 140 }}>
                <div className="hint">Kind</div>
                <select
                  className="select"
                  value={editing.draft.kind}
                  onChange={(e) => {
                    const kind = e.target.value as QuickPromptPresetKind;
                    setEditing({ ...editing, draft: { ...editing.draft, kind } });
                  }}
                >
                  <option value="summary">Summary</option>
                  <option value="bullets">Bullets</option>
                  <option value="plain">Plain</option>
                  <option value="template">Template</option>
                </select>
              </div>
            </div>

            <div className="field">
              <div className="hint">Description (optional)</div>
              <input
                className="input"
                value={editing.draft.description ?? ''}
                onChange={(e) => setEditing({ ...editing, draft: { ...editing.draft, description: e.target.value } })}
                placeholder="Shown in tooltips; keep it short"
              />
            </div>

            {editing.draft.kind === 'summary' || editing.draft.kind === 'bullets' ? (
              <div className="field" style={{ width: 160 }}>
                <div className="hint">Max items</div>
                <input
                  className="input"
                  type="number"
                  min={1}
                  max={80}
                  value={editing.draft.maxItems ?? ''}
                  onChange={(e) => {
                    const v = e.target.value;
                    setEditing({
                      ...editing,
                      draft: { ...editing.draft, maxItems: v ? Math.max(1, Math.min(80, Number(v))) : undefined },
                    });
                  }}
                />
              </div>
            ) : null}

            {editing.draft.kind === 'template' ? (
              <div className="field">
                <div className="hint">Template (use {{input}})</div>
                <textarea
                  className="textarea"
                  rows={6}
                  value={editing.draft.template ?? ''}
                  onChange={(e) => setEditing({ ...editing, draft: { ...editing.draft, template: e.target.value } })}
                  placeholder="Instruction:\n\n{{input}}"
                />
              </div>
            ) : null}

            <div className="card-row">
              <button className="btn" onClick={() => void savePresetDraft()}>
                Save
              </button>
              <button className="btn secondary" onClick={() => cancelEdit()}>
                Cancel
              </button>
              <div style={{ flex: 1 }} />
              {editing.mode === 'edit' ? (
                <button className="btn danger" onClick={() => void deletePreset(editing.draft.id)}>
                  Delete
                </button>
              ) : null}
            </div>

            <div className="hint">Preset id: {editing.draft.id}</div>
          </div>
        ) : null}
      </section>

      <section className="sp-section">
        <div className="label">MiniDoc (shared with in-page overlay)</div>
        <textarea
          className="textarea"
          value={text}
          onChange={(e) => void saveMiniDoc(e.target.value)}
          placeholder="This is the same text you see in the MiniDoc overlay."
          rows={10}
        />
      </section>

      <section className="sp-section">
        <div className="label">Quick Prompt (last run)</div>
        {quick ? (
          <div className="card">
            <div className="card-row">
              <div className="pill">Preset</div>
              <div className="mono" title={quick.presetId}>
                {(quick as any).presetLabel || quick.presetId}
              </div>
              <div style={{ flex: 1 }} />
              <button className="btn" onClick={() => void copyQuickToClipboard()}>
                Copy
              </button>
            </div>

            <div className="card-row">
              <div className="pill">When</div>
              <div className="mono">{quickMeta?.when}</div>
            </div>

            {quickMeta?.title ? (
              <div className="card-row">
                <div className="pill">Page</div>
                <div className="mono" title={quickMeta.title}>
                  {quickMeta.title}
                </div>
              </div>
            ) : null}

            <textarea className="textarea" value={quick.output} readOnly rows={8} />
          </div>
        ) : (
          <div className="hint">Select text on a page → choose a preset → Run. Result lands here.</div>
        )}
      </section>

      <section className="sp-section">
        <div className="section-header">
          <div className="label">Run Log</div>
          <div className="hint">Last {Math.min(runs.length, 15)} commands</div>
        </div>

        {runs.length ? (
          <div className="run-list">
            {runs.slice(0, 15).map((r) => {
              const when = new Date(r.at).toLocaleTimeString();
              return (
                <div key={r.requestId} className={`run-row ${r.ok ? 'ok' : 'bad'}`}>
                  <div className="mono" title={r.commandId}>
                    {r.commandId}
                  </div>
                  <div className="pill">{when}</div>
                  <div className="pill">{r.ok ? 'OK' : 'ERR'}</div>
                  {r.summary ? (
                    <div className="hint" title={r.summary}>
                      {r.summary}
                    </div>
                  ) : (
                    <div className="hint" />
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="hint">No runs yet. Highlight text on a page → Run a Quick Prompt.</div>
        )}
      </section>

      {error ? <div className="error">{error}</div> : null}

      <footer className="sp-footer">
        <div className="hint">
          Tip: MiniDoc + QuickPrompt are content-script UIs (Shadow DOM). Side panel is the full React app.
        </div>
      </footer>
    </div>
  );
}
