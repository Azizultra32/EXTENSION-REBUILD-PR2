import { defineBackground } from 'wxt/sandbox';
import type {
  CommandResultMessage,
  CommandRunLogEntry,
  MsgFromBackground,
  MsgToBackground,
  QuickPromptResultMessage,
  RunCommandRequest,
  RunQuickPromptRequest,
} from '../shared/protocol';
import { findPreset, runQuickPrompt } from '../shared/quickprompts';
import { loadQuickPromptPresets } from '../shared/quickpromptStore';
import { getLocal, setLocal, STORAGE_KEYS } from '../shared/storage';

const RUN_LOG_MAX = 80;

async function recordRun(entry: CommandRunLogEntry): Promise<void> {
  const prevRuns = await getLocal<CommandRunLogEntry[]>(STORAGE_KEYS.commandRuns, []);
  const runs = [entry, ...prevRuns].slice(0, RUN_LOG_MAX);
  await setLocal(STORAGE_KEYS.commandRuns, runs);

  const prevLast = await getLocal<Record<string, CommandRunLogEntry>>(STORAGE_KEYS.commandLastById, {});
  prevLast[entry.commandId] = entry;
  await setLocal(STORAGE_KEYS.commandLastById, prevLast);
}

function makeCmdResult(req: RunCommandRequest, ok: boolean, result?: unknown, error?: string): CommandResultMessage {
  return {
    type: 'COMMAND_RESULT',
    requestId: req.requestId,
    commandId: req.commandId,
    ok,
    at: Date.now(),
    ...(ok ? { result } : { error: error ?? 'Command failed' }),
  };
}

async function handleCommand(req: RunCommandRequest, sender: chrome.runtime.MessageSender): Promise<CommandResultMessage> {
  try {
    switch (req.commandId) {
      case 'sidepanel.open': {
        const tabId = req.context?.tabId ?? sender.tab?.id;
        if (typeof tabId !== 'number') throw new Error('Missing tabId');
        await chrome.sidePanel.open({ tabId });
        return makeCmdResult(req, true, { opened: true });
      }

      default:
        throw new Error(`Unknown commandId: ${req.commandId}`);
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return makeCmdResult(req, false, undefined, msg);
  }
}

export default defineBackground(() => {
  // Allow users to open the side panel by clicking the action icon.
  chrome.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: true })
    .catch((error) => console.error('sidePanel.setPanelBehavior failed:', error));

  // Seed presets once so all contexts have something to render.
  loadQuickPromptPresets().catch((error) => console.error('loadQuickPromptPresets failed:', error));

  chrome.runtime.onMessage.addListener((msg: MsgToBackground | QuickPromptResultMessage | CommandResultMessage, sender, sendResponse) => {
    (async () => {
      try {
        if (!msg || typeof msg !== 'object' || !('type' in msg)) {
          sendResponse({ ok: false, error: 'Invalid message' } satisfies MsgFromBackground);
          return;
        }

        // Broadcast messages may be sent without expecting a response.
        if (msg.type === 'QUICK_PROMPT_RESULT') {
          // Record a run entry so the side panel can show "Run Log".
          void recordRun({
            requestId: `qp_${msg.at}`,
            commandId: 'quickprompt.run',
            ok: true,
            at: msg.at,
            summary: msg.presetLabel,
          }).catch(() => {});

          // Side panel also listens via runtime.onMessage; nothing else to do.
          sendResponse({ ok: true } satisfies MsgFromBackground);
          return;
        }

        if (msg.type === 'COMMAND_RESULT') {
          void recordRun({
            requestId: msg.requestId,
            commandId: msg.commandId,
            ok: msg.ok,
            at: msg.at,
            summary: msg.ok ? undefined : msg.error,
          }).catch(() => {});
          sendResponse({ ok: true } satisfies MsgFromBackground);
          return;
        }

        switch (msg.type) {
          case 'PING': {
            sendResponse({ ok: true } satisfies MsgFromBackground);
            return;
          }

          case 'OPEN_SIDEPANEL': {
            const tabId = sender.tab?.id;
            if (typeof tabId !== 'number') {
              sendResponse({ ok: false, error: 'Missing sender.tab.id' } satisfies MsgFromBackground);
              return;
            }
            await chrome.sidePanel.open({ tabId });
            sendResponse({ ok: true } satisfies MsgFromBackground);
            return;
          }

          case 'RUN_QUICK_PROMPT': {
            const req = msg as RunQuickPromptRequest;
            const tabId = sender.tab?.id;

            const presets = await loadQuickPromptPresets();
            const preset = findPreset(presets, req.presetId) ?? presets[0];
            if (!preset) throw new Error('No quick prompt presets configured');

            const output = runQuickPrompt(preset, req.selectionText);

            const result: QuickPromptResultMessage = {
              type: 'QUICK_PROMPT_RESULT',
              presetId: preset.id,
              presetLabel: preset.label,
              input: req.selectionText,
              output,
              at: Date.now(),
              context: req.context,
            };

            await setLocal(STORAGE_KEYS.quickPromptLast, result);

            // Broadcast to all extension contexts (side panel, content scripts)
            chrome.runtime.sendMessage(result).catch(() => {});

            // Optionally open the side panel if we have a tab id (gesture constraints may apply)
            if (typeof tabId === 'number') {
              chrome.sidePanel.open({ tabId }).catch(() => {});
            }

            sendResponse({ ok: true } satisfies MsgFromBackground);
            return;
          }

          case 'RUN_COMMAND': {
            const req = msg as RunCommandRequest;
            const result = await handleCommand(req, sender);

            void recordRun({
              requestId: result.requestId,
              commandId: result.commandId,
              ok: result.ok,
              at: result.at,
              summary: result.ok ? undefined : result.error,
            }).catch(() => {});

            sendResponse(result);
            return;
          }

          default: {
            sendResponse({ ok: false, error: 'Unknown message type' } satisfies MsgFromBackground);
            return;
          }
        }
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        sendResponse({ ok: false, error: message } satisfies MsgFromBackground);
      }
    })();

    return true;
  });
});
