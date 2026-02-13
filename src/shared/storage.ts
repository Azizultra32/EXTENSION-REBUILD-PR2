export const STORAGE_KEYS = {
  minidocText: 'assistmd:minidocText',
  quickPromptLast: 'assistmd:quickPromptLast',
  quickPromptPresets: 'assistmd:quickPromptPresets',
  quickPromptSelectedPresetId: 'assistmd:quickPromptSelectedPresetId',
  commandRuns: 'assistmd:commandRuns',
  commandLastById: 'assistmd:commandLastById',
} as const;

export type StorageKey = (typeof STORAGE_KEYS)[keyof typeof STORAGE_KEYS];

export function getLocal<T>(key: StorageKey, fallback: T): Promise<T> {
  return new Promise((resolve, reject) => {
    chrome.storage.local.get({ [key]: fallback } as Record<string, unknown>, (items) => {
      const err = chrome.runtime.lastError;
      if (err) return reject(new Error(err.message));
      resolve(items[key] as T);
    });
  });
}

export function setLocal<T>(key: StorageKey, value: T): Promise<void> {
  return new Promise((resolve, reject) => {
    chrome.storage.local.set({ [key]: value } as Record<string, unknown>, () => {
      const err = chrome.runtime.lastError;
      if (err) return reject(new Error(err.message));
      resolve();
    });
  });
}

export function onLocalChange<T>(
  key: StorageKey,
  handler: (next: T) => void,
): () => void {
  const listener: Parameters<typeof chrome.storage.onChanged.addListener>[0] = (changes, area) => {
    if (area !== 'local') return;
    const change = changes[key];
    if (!change) return;
    handler(change.newValue as T);
  };
  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}
