import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { defaultMini, loadValue, MINI_KEY, validMini, type MiniPreferences } from '../utils/workspace';
import {
  isDesktopHost,
  postToDesktopHost,
  subscribeDesktopMessages,
  type DesktopStateSyncPayload,
  type HostToWebMessage,
} from '../utils/desktopBridge';

export type { DesktopStateSyncPayload } from '../utils/desktopBridge';

export interface DesktopBridgeHandlers {
  onTogglePlay: () => void;
  onToggleMute: () => void;
  onSelectPreset: (presetId: string) => void;
}

export interface DesktopBridgeApi {
  miniOptions: MiniPreferences;
  setMiniOption: (key: 'snap' | 'fade' | 'pinned', value: boolean) => void;
  isDesktop: boolean;
  isMini: boolean;
  pinned: boolean;
  setMini: (enabled: boolean) => void;
  setPinned: (enabled: boolean) => void;
  isMaximized: boolean;
  isHidden: boolean;
  autoStart: boolean;
  hotkey: string;
  minimize: () => void;
  toggleMaximize: () => void;
  closeToTray: () => void;
  quitApp: () => void;
  startDrag: () => void;
  setAutoStart: (enabled: boolean) => void;
  syncState: (payload: DesktopStateSyncPayload) => void;
}

const DEFAULT_HOTKEY = 'Ctrl+Alt+Space';

function readDocumentHidden(): boolean {
  return typeof document !== 'undefined' ? Boolean(document.hidden) : false;
}

export function useDesktopBridge(handlers: DesktopBridgeHandlers): DesktopBridgeApi {
  const isDesktop = useMemo(() => isDesktopHost(), []);

  const [mini, setMiniState] = useState({ enabled: false, pinned: true });
  const [miniOptions, setOptions] = useState(() => loadValue(MINI_KEY, validMini, defaultMini));
  const setMiniOption = (key: 'snap' | 'fade' | 'pinned', value: boolean) =>
    setOptions(prev => ({ ...prev, [key]: value }));
  useEffect(() => {
    try { localStorage.setItem(MINI_KEY, JSON.stringify(miniOptions)); } catch { /* Session only. */ }
    const { position, snap, pinned, fade } = miniOptions;
    postToDesktopHost({ type: 'win:miniOptions', snap, pinned, fade, ...position });
  }, [miniOptions]);
  const [isMaximized, setIsMaximized] = useState<boolean>(false);
  const [hostHidden, setHostHidden] = useState<boolean>(false);
  const [docHidden, setDocHidden] = useState<boolean>(readDocumentHidden);
  const [autoStart, setAutoStartState] = useState<boolean>(false);
  const [hotkey, setHotkey] = useState<string>(DEFAULT_HOTKEY);

  const handlersRef = useRef<DesktopBridgeHandlers>(handlers);
  handlersRef.current = handlers;

  const lastSyncRef = useRef<DesktopStateSyncPayload | null>(null);

  // Track browser/WebView document visibility so isHidden works seamlessly everywhere.
  useEffect(() => {
    if (typeof document === 'undefined') return;

    const handleVisibilityChange = () => {
      setDocHidden(Boolean(document.hidden));
    };

    handleVisibilityChange();
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  // Subscribe once to WebView2 host messages and send initial app:ready handshake.
  useEffect(() => {
    if (!isDesktop) return;

    const handleHostMessage = (message: HostToWebMessage) => {
      switch (message.type) {
        case 'host:init':
          setIsMaximized(message.isMaximized);
          setAutoStartState(message.autoStart);
          setHotkey(message.hotkey);
          // Re-push latest mixer snapshot so tray labels reflect current state immediately.
          if (lastSyncRef.current) {
            postToDesktopHost({ type: 'app:stateSync', ...lastSyncRef.current });
          }
          break;

        case 'host:position':
          setOptions(prev => ({ ...prev, position: { x: message.x, y: message.y } }));
          break;

        case 'host:mini':
          setMiniState(message);
          break;

        case 'host:windowState':
          setIsMaximized(message.isMaximized);
          break;

        case 'host:visibility':
          setHostHidden(message.hidden);
          break;

        case 'host:autoStartChanged':
          setAutoStartState(message.enabled);
          break;

        case 'host:command':
          if (message.command === 'togglePlay') {
            handlersRef.current.onTogglePlay();
          } else if (message.command === 'toggleMute') {
            handlersRef.current.onToggleMute();
          } else if (message.command === 'selectPreset' && message.presetId) {
            handlersRef.current.onSelectPreset(message.presetId);
          }
          break;
      }
    };

    const unsubscribe = subscribeDesktopMessages(handleHostMessage);
    postToDesktopHost({ type: 'app:ready' });

    return unsubscribe;
  }, [isDesktop]);

  const minimize = useCallback(() => {
    postToDesktopHost({ type: 'win:minimize' });
  }, []);

  const toggleMaximize = useCallback(() => {
    postToDesktopHost({ type: 'win:toggleMaximize' });
  }, []);

  const closeToTray = useCallback(() => {
    postToDesktopHost({ type: 'win:close' });
  }, []);

  const quitApp = useCallback(() => {
    postToDesktopHost({ type: 'win:quit' });
  }, []);

  const startDrag = useCallback(() => {
    postToDesktopHost({ type: 'win:startDrag' });
  }, []);

  const setAutoStart = useCallback((enabled: boolean) => {
    const next = Boolean(enabled);
    setAutoStartState(next);
    postToDesktopHost({ type: 'app:setAutoStart', enabled: next });
  }, []);

  const syncState = useCallback((payload: DesktopStateSyncPayload) => {
    const prev = lastSyncRef.current;
    if (
      prev &&
      prev.isPlaying === payload.isPlaying &&
      prev.isMuted === payload.isMuted &&
      prev.sceneName === payload.sceneName &&
      prev.activePresetId === payload.activePresetId
    ) {
      return;
    }

    lastSyncRef.current = {
      isPlaying: payload.isPlaying,
      isMuted: payload.isMuted,
      sceneName: payload.sceneName,
      activePresetId: payload.activePresetId,
    };

    postToDesktopHost({
      type: 'app:stateSync',
      isPlaying: payload.isPlaying,
      isMuted: payload.isMuted,
      sceneName: payload.sceneName,
      activePresetId: payload.activePresetId,
    });
  }, []);

  const isHidden = hostHidden || docHidden;

  return {
    isDesktop,
    isMini: mini.enabled,
    miniOptions,
    setMiniOption,
    pinned: miniOptions.pinned,
    setMini: enabled => postToDesktopHost({ type: 'win:mini', enabled }),
    setPinned: enabled => setMiniOption('pinned', enabled),
    isMaximized,
    isHidden,
    autoStart,
    hotkey,
    minimize,
    toggleMaximize,
    closeToTray,
    quitApp,
    startDrag,
    setAutoStart,
    syncState,
  };
}
