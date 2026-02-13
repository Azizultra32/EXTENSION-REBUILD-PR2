# AssistMD Extension (Scratch)

**What this is:** a clean MV3 Chrome extension baseline with:
- React Side Panel (main UI)
- In-page "MiniDoc" overlay (content script UI, Shadow DOM isolated)
- In-page "QuickPrompt" selection popover (highlight text → pick preset → result lands in Side Panel)
- Typed-ish shared state via `chrome.storage.local`
- Background service worker that can open the side panel programmatically (plus action-click opens it)

## Quickstart

```bash
pnpm i
pnpm dev
```

WXT will start dev mode and load the unpacked extension automatically.

## Build / Package

```bash
pnpm build
pnpm zip
```

## Where things live

- `src/entrypoints/background.ts` – MV3 service worker (orchestration)
- `src/entrypoints/sidepanel/*` – React side panel app
- `src/entrypoints/minidoc.content/*` – React content-script UI (MiniDoc overlay)
- `src/shared/*` – shared logic (storage + allowlist)
