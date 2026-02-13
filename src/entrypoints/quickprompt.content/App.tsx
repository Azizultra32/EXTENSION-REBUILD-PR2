import { useEffect, useMemo, useRef, useState } from 'react';
import type { QuickPromptPresetId, QuickPromptResultMessage } from '../../shared/protocol';
import { findPreset, runQuickPrompt, type QuickPromptPreset } from '../../shared/quickprompts';
import { loadQuickPromptPresets } from '../../shared/quickpromptStore';
import { getLocal, onLocalChange, setLocal, STORAGE_KEYS } from '../../shared/storage';

type Rect = { x: number; y: number; width: number; height: number };

function isEditableElement(el: Element | null): boolean {
  if (!el) return false;
  const tag = (el as HTMLElement).tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return true;
  return (el as HTMLElement).isContentEditable;
}

function getSelectionPayload() {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return null;

  const text = sel.toString().trim();
  if (!text || text.length < 3) return null;

  // Ignore selections inside editable fields: physician likely selecting to copy/paste.
  const anchorNode = sel.anchorNode as Node | null;
  const anchorEl = anchorNode
    ? anchorNode.nodeType === Node.ELEMENT_NODE
      ? (anchorNode as Element)
      : anchorNode.parentElement
    : null;
  if (isEditableElement(anchorEl)) return null;

  const range = sel.getRangeAt(0);
  const rect = range.getBoundingClientRect();
  if (!rect) return null;
  if (rect.width === 0 && rect.height === 0) return null;

  const r: Rect = { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
  return {
    text,
    rect: r,
    context: { url: location.href, title: document.title },
  };
}

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(n, max));
}

function computePosition(rect: Rect, popW: number, popH: number) {
  const pad = 8;

  // Default: above-right-ish of selection.
  let left = rect.x + rect.width - popW;
  let top = rect.y - popH - pad;

  // If too high, go below.
  if (top < pad) top = rect.y + rect.height + pad;

  left = clamp(left, pad, window.innerWidth - popW - pad);
  top = clamp(top, pad, window.innerHeight - popH - pad);

  return { left, top };
}

export default function App() {
  const [presets, setPresets] = useState<QuickPromptPreset[]>([]);
  const [visible, setVisible] = useState(false);
  const [selectionText, setSelectionText] = useState('');
  const [rect, setRect] = useState<Rect | null>(null);
  const [presetId, setPresetId] = useState<QuickPromptPresetId>('');
  const [running, setRunning] = useState(false);
  const [hint, setHint] = useState<string>('');

  const popRef = useRef<HTMLDivElement | null>(null);
  const lastSelHash = useRef<string>('');
  const lastContext = useRef<{ url?: string; title?: string } | undefined>(undefined);

  const pos = useMemo(() => {
    if (!rect) return { left: 12, top: 12 };
    const w = popRef.current?.offsetWidth ?? 360;
    const h = popRef.current?.offsetHeight ?? 44;
    return computePosition(rect, w, h);
  }, [rect, visible]);

  // Load presets + selected preset id.
  useEffect(() => {
    let alive = true;

    (async () => {
      const [p, selected] = await Promise.all([
        loadQuickPromptPresets(),
        getLocal<string>(STORAGE_KEYS.quickPromptSelectedPresetId, ''),
      ]);

      if (!alive) return;
      setPresets(p);

      const initial = p.find((x) => x.id === selected)?.id ?? p[0]?.id ?? '';
      setPresetId(initial);

      // Keep selected id coherent if it was invalid.
      if (initial && initial !== selected) {
        await setLocal(STORAGE_KEYS.quickPromptSelectedPresetId, initial).catch(() => {});
      }
    })().catch(() => {
      // swallow — UI should still not crash
    });

    const unsubPresets = onLocalChange<unknown>(STORAGE_KEYS.quickPromptPresets, () => {
      loadQuickPromptPresets()
        .then((p) => {
          if (!alive) return;
          setPresets(p);
          setPresetId((prev) => (p.some((x) => x.id === prev) ? prev : (p[0]?.id ?? '')));
        })
        .catch(() => {});
    });

    return () => {
      alive = false;
      unsubPresets();
    };
  }, []);

  useEffect(() => {
    function hide() {
      setVisible(false);
      setSelectionText('');
      setRect(null);
      setHint('');
      lastSelHash.current = '';
      lastContext.current = undefined;
    }

    function onMouseUp() {
      // Let the selection settle.
      window.setTimeout(() => {
        const payload = getSelectionPayload();
        if (!payload) {
          hide();
          return;
        }

        // Ignore if selection was in our own shadow UI.
        // (If user is selecting inside popover, anchorNode could be in our host.)
        const active = document.activeElement as Element | null;
        if (active && active.closest?.('assistmd-quickprompt')) {
          hide();
          return;
        }

        const hash = `${payload.text.length}:${payload.text.slice(0, 32)}:${payload.text.slice(-32)}`;
        if (hash === lastSelHash.current) return; // no jitter

        lastSelHash.current = hash;
        lastContext.current = payload.context;

        setSelectionText(payload.text);
        setRect(payload.rect);
        setVisible(true);

        setHint(payload.text.replace(/\s+/g, ' ').slice(0, 90));
      }, 0);
    }

    function onSelectionChange() {
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0 || !sel.toString().trim()) {
        hide();
      }
    }

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') hide();
    }

    function onDocMouseDown(e: MouseEvent) {
      if (!visible) return;
      const path = (e.composedPath?.() ?? []) as EventTarget[];
      if (path.includes(popRef.current as any)) return;
      hide();
    }

    document.addEventListener('mouseup', onMouseUp, true);
    document.addEventListener('selectionchange', onSelectionChange, true);
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('mousedown', onDocMouseDown, true);

    return () => {
      document.removeEventListener('mouseup', onMouseUp, true);
      document.removeEventListener('selectionchange', onSelectionChange, true);
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('mousedown', onDocMouseDown, true);
    };
  }, [visible]);

  async function run() {
    if (!selectionText) return;
    setRunning(true);
    try {
      const preset = findPreset(presets, presetId) ?? presets[0];
      if (!preset) {
        setHint('No presets configured');
        return;
      }

      // Persist user selection so next highlight defaults to the same preset.
      await setLocal(STORAGE_KEYS.quickPromptSelectedPresetId, preset.id).catch(() => {});

      const output = runQuickPrompt(preset, selectionText);

      const msg: QuickPromptResultMessage = {
        type: 'QUICK_PROMPT_RESULT',
        presetId: preset.id,
        presetLabel: preset.label,
        input: selectionText,
        output,
        at: Date.now(),
        context: lastContext.current,
      };

      // Persist last result for the side panel + future features
      await setLocal(STORAGE_KEYS.quickPromptLast, msg);

      // Broadcast so sidepanel can react instantly
      chrome.runtime.sendMessage(msg).catch(() => {});

      // Optional: open side panel for the result (user gesture dependent)
      chrome.runtime.sendMessage({ type: 'OPEN_SIDEPANEL' }).catch(() => {});

      setHint('Saved → Side Panel');
      // Keep popover open briefly
      window.setTimeout(() => setVisible(false), 450);
    } finally {
      setRunning(false);
    }
  }

  if (!visible || !rect) return null;

  return (
    <div className="assistmd-qp-root" style={{ left: pos.left, top: pos.top }}>
      <div className="assistmd-qp-popover" ref={popRef}>
        <div className="assistmd-qp-pill" title="AssistMD Quick Prompt">
          ⚡ Quick
        </div>

        <div className="assistmd-qp-select-wrap">
          <select
            className="assistmd-qp-select"
            value={presetId}
            onChange={(e) => {
              const next = e.target.value;
              setPresetId(next);
              setLocal(STORAGE_KEYS.quickPromptSelectedPresetId, next).catch(() => {});
            }}
            aria-label="Quick prompt preset"
          >
            {presets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </div>

        <button className="assistmd-qp-btn" onClick={() => void run()} disabled={running || !presets.length}>
          {running ? 'Running…' : 'Run'}
        </button>

        <button className="assistmd-qp-btn secondary" onClick={() => setVisible(false)} title="Dismiss">
          ✕
        </button>

        <div className="assistmd-qp-hint" title={hint}>
          {hint}
        </div>
      </div>
    </div>
  );
}
