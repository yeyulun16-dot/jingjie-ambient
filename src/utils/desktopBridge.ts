import packageInfo from '../../package.json' with { type: 'json' };

export interface DesktopStateSyncPayload {
  isPlaying: boolean;
  isMuted: boolean;
  sceneName: string;
  activePresetId: string | null;
}

export type WebToHostMessage =
  | { type: 'win:miniOptions'; pinned: boolean; snap: boolean; fade: boolean; x?: number; y?: number }
  | { type: 'app:ready' }
  | { type: 'win:mini'; enabled: boolean }
  | { type: 'win:minimize' }
  | { type: 'win:toggleMaximize' }
  | { type: 'win:close' }
  | { type: 'win:quit' }
  | { type: 'win:startDrag' }
  | { type: 'app:setAutoStart'; enabled: boolean }
  | ({ type: 'app:stateSync' } & DesktopStateSyncPayload);

export type HostCommandName = 'togglePlay' | 'toggleMute' | 'selectPreset';

export type HostToWebMessage =
  | { type: 'host:presence'; away: boolean; at: number }
  | { type: 'host:position'; x: number; y: number }
  | { type: 'host:mini'; enabled: boolean; pinned: boolean }
  | {
      type: 'host:init';
      isDesktop: true;
      isMaximized: boolean;
      autoStart: boolean;
      hotkey: string;
      appVersion: string;
    }
  | {
      type: 'host:windowState';
      isMaximized: boolean;
    }
  | {
      type: 'host:visibility';
      hidden: boolean;
    }
  | {
      type: 'host:command';
      command: HostCommandName;
      presetId?: string;
    }
  | {
      type: 'host:autoStartChanged';
      enabled: boolean;
    };

interface WebView2MessageEvent {
  readonly data: unknown;
}

interface WebView2HostObject {
  postMessage: (message: unknown) => void;
  addEventListener: (
    type: 'message',
    listener: (event: WebView2MessageEvent) => void,
  ) => void;
  removeEventListener: (
    type: 'message',
    listener: (event: WebView2MessageEvent) => void,
  ) => void;
}

interface WindowWithWebView2 extends Window {
  chrome?: {
    webview?: WebView2HostObject;
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function getWebView2(): WebView2HostObject | null {
  if (typeof window === 'undefined') return null;
  const webview = (window as WindowWithWebView2).chrome?.webview;
  if (
    !webview ||
    typeof webview.postMessage !== 'function' ||
    typeof webview.addEventListener !== 'function' ||
    typeof webview.removeEventListener !== 'function'
  ) {
    return null;
  }
  return webview;
}

export function isDesktopHost(): boolean {
  return Boolean(getWebView2());
}

export function postToDesktopHost(message: WebToHostMessage): boolean {
  const webview = getWebView2();
  if (!webview) return false;

  try {
    webview.postMessage(message);
    return true;
  } catch {
    return false;
  }
}

export function parseHostMessage(raw: unknown): HostToWebMessage | null {
  let payload: unknown = raw;

  if (typeof payload === 'string') {
    const trimmed = payload.trim();
    if (!trimmed) return null;
    try {
      payload = JSON.parse(trimmed);
    } catch {
      return null;
    }
  }

  if (!isRecord(payload) || typeof payload.type !== 'string') {
    return null;
  }

  switch (payload.type) {
    case 'host:presence':
      if (typeof payload.away !== 'boolean' || typeof payload.at !== 'number' || !Number.isSafeInteger(payload.at) || payload.at <= 0) return null;
      return { type: 'host:presence', away: payload.away, at: payload.at };
    case 'host:position':
      if (typeof payload.x !== 'number' || typeof payload.y !== 'number' ||
          !Number.isInteger(payload.x) || !Number.isInteger(payload.y)) return null;
      return { type: 'host:position', x: payload.x, y: payload.y };
    case 'host:init':
      return {
        type: 'host:init',
        isDesktop: true,
        isMaximized: Boolean(payload.isMaximized),
        autoStart: Boolean(payload.autoStart),
        hotkey:
          typeof payload.hotkey === 'string' && payload.hotkey.trim().length > 0
            ? payload.hotkey.trim()
            : 'Ctrl+Alt+Space',
        appVersion: typeof payload.appVersion === 'string' ? payload.appVersion : packageInfo.version,
      };

    case 'host:mini':
      if (typeof payload.enabled !== 'boolean' || typeof payload.pinned !== 'boolean') return null;
      return { type: 'host:mini', enabled: payload.enabled, pinned: payload.pinned };

    case 'host:windowState':
      if (typeof payload.isMaximized !== 'boolean') return null;
      return {
        type: 'host:windowState',
        isMaximized: payload.isMaximized,
      };

    case 'host:visibility':
      if (typeof payload.hidden !== 'boolean') return null;
      return {
        type: 'host:visibility',
        hidden: payload.hidden,
      };

    case 'host:command': {
      const cmd = payload.command;
      if (cmd !== 'togglePlay' && cmd !== 'toggleMute' && cmd !== 'selectPreset') {
        return null;
      }
      const presetId =
        typeof payload.presetId === 'string' && payload.presetId.trim().length > 0
          ? payload.presetId.trim()
          : undefined;
      return presetId !== undefined
        ? { type: 'host:command', command: cmd, presetId }
        : { type: 'host:command', command: cmd };
    }

    case 'host:autoStartChanged':
      if (typeof payload.enabled !== 'boolean') return null;
      return {
        type: 'host:autoStartChanged',
        enabled: payload.enabled,
      };

    default:
      return null;
  }
}

export function subscribeDesktopMessages(
  listener: (message: HostToWebMessage) => void,
): () => void {
  const webview = getWebView2();
  if (!webview) {
    return () => {};
  }

  const handleMessage = (event: WebView2MessageEvent) => {
    const parsed = parseHostMessage(event.data);
    if (parsed) {
      listener(parsed);
    }
  };

  webview.addEventListener('message', handleMessage);
  return () => {
    try {
      webview.removeEventListener('message', handleMessage);
    } catch {
      // Ignore cleanup errors if WebView2 host is tearing down.
    }
  };
}
