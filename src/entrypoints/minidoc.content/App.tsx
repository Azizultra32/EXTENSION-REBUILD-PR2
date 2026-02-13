import { useEffect, useMemo, useState } from 'react';
import { getLocal, onLocalChange, setLocal, STORAGE_KEYS } from '../../shared/storage';

type BgResponse = { ok: true } | { ok: false; error: string };

export default function App() {
  const [text, setText] = useState('');
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);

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

    const unsub = onLocalChange<string>(STORAGE_KEYS.minidocText, (next) => setText(next ?? ''));

    return () => {
      alive = false;
      unsub();
    };
  }, []);

  const lastCharCount = useMemo(() => text.length, [text]);

  async function persist(next: string) {
    setText(next);
    setStatus('saving');
    setError(null);

    try {
      await setLocal(STORAGE_KEYS.minidocText, next);
      setStatus('saved');
      // reset after a beat
      window.setTimeout(() => setStatus('idle'), 600);
    } catch (e) {
      setStatus('error');
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function openSidePanel() {
    setError(null);

    try {
      const resp = (await chrome.runtime.sendMessage({ type: 'OPEN_SIDEPANEL' })) as BgResponse;
      if (!resp?.ok) {
        throw new Error(resp?.error ?? 'Failed to open side panel');
      }
    } catch (e) {
      // Some Chrome versions are picky about "user gesture" context for sidePanel.open().
      // Fallback is always: click the extension action icon.
      setError((e instanceof Error ? e.message : String(e)) + ' (fallback: click the AssistMD toolbar icon)');
    }
  }

  return (
    <div className="assistmd-minidoc">
      <div className="assistmd-header">
        <div className="assistmd-title">
          <span className="dot" aria-hidden="true" />
          MiniDoc
        </div>

        <button className="btn" onClick={openSidePanel} title="Open Side Panel">
          Open
        </button>
      </div>

      <textarea
        className="textarea"
        value={text}
        onChange={(e) => void persist(e.target.value)}
        placeholder="Quick scratchpad…"
        rows={6}
      />

      <div className="assistmd-footer">
        <div className="meta">
          <span>{lastCharCount} chars</span>
          <span className={`status status-${status}`}>{status}</span>
        </div>

        {error ? <div className="error">{error}</div> : null}
      </div>
    </div>
  );
}
