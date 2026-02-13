export type QuickPromptPresetId = string;

// Generic command bus primitives (used to keep micro-features pluggable).
export type CommandId = string;

export type RunCommandRequest = {
  type: 'RUN_COMMAND';
  requestId: string;
  commandId: CommandId;
  payload?: unknown;
  context?: {
    tabId?: number;
    frameId?: number;
  };
};

export type CommandResultMessage = {
  type: 'COMMAND_RESULT';
  requestId: string;
  commandId: CommandId;
  ok: boolean;
  at: number; // epoch ms
  result?: unknown;
  error?: string;
};

export type CommandRunLogEntry = {
  requestId: string;
  commandId: CommandId;
  ok: boolean;
  at: number; // epoch ms
  summary?: string;
};

export type RunQuickPromptRequest = {
  type: 'RUN_QUICK_PROMPT';
  presetId: QuickPromptPresetId;
  selectionText: string;
  context?: {
    url?: string;
    title?: string;
  };
};

export type QuickPromptResultMessage = {
  type: 'QUICK_PROMPT_RESULT';
  presetId: QuickPromptPresetId;
  presetLabel: string;
  input: string;
  output: string;
  at: number; // epoch ms
  context?: {
    url?: string;
    title?: string;
  };
};

export type MsgToBackground =
  | { type: 'PING' }
  | { type: 'OPEN_SIDEPANEL' }
  | RunQuickPromptRequest
  | RunCommandRequest;

export type MsgFromBackground = { ok: true } | { ok: false; error: string };

// Broadcast-only (runtime.sendMessage) message to notify panels/content scripts.
export type BroadcastMsg = QuickPromptResultMessage | CommandResultMessage;
