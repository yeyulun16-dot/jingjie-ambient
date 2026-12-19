import { useEffect, useRef } from 'react';
import type { HistoryDirection } from '../utils/mixHistory';

export interface UseKeyboardShortcutsOptions {
  onHistory: (direction: HistoryDirection) => void;
  isDialogOpen: boolean;
  isMini: boolean;
  onExitMini: () => void;
  onTogglePlay: () => void;
  onToggleMute: () => void;
  onSurpriseMix: () => void;
  onToggleZen: () => void;
  onExitZen: () => void;
  isZen: boolean;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;

  const tagName = target.tagName;
  if (tagName === 'INPUT' || tagName === 'TEXTAREA' || tagName === 'SELECT') {
    return true;
  }

  if (target.isContentEditable) {
    return true;
  }

  return target.closest('[contenteditable="true"], [contenteditable=""]') !== null;
}

function isTextInputElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;

  const tagName = target.tagName;
  if (tagName === 'TEXTAREA' || tagName === 'SELECT') return true;
  if (tagName === 'INPUT') {
    const input = target as HTMLInputElement;
    return input.type !== 'range' && input.type !== 'checkbox' && input.type !== 'button';
  }
  if (target.isContentEditable) return true;
  return target.closest('[contenteditable="true"], [contenteditable=""]') !== null;
}

export function useKeyboardShortcuts(options: UseKeyboardShortcutsOptions): void {
  const optionsRef = useRef<UseKeyboardShortcutsOptions>(options);
  optionsRef.current = options;

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) return;
      const current = optionsRef.current;
      if (event.altKey || current.isDialogOpen) return;
      if (event.ctrlKey || event.metaKey) {
        if (isTextInputElement(event.target)) return;
        const key = event.key.toLowerCase();
        if (key === 'z' || (key === 'y' && !event.shiftKey)) {
          event.preventDefault();
          if (!event.repeat) current.onHistory(key === 'y' || event.shiftKey ? 'redo' : 'undo');
        }
        return;
      }

      // Allow Escape to exit Zen mode even if a range slider inside Zen overlay has focus.
      if (event.key === 'Escape') {
        if (current.isMini) {
          event.preventDefault();
          current.onExitMini();
          return;
        }
        if (current.isZen && !isTextInputElement(event.target)) {
          event.preventDefault();
          current.onExitZen();
        }
        return;
      }

      if (isEditableElement(event.target)) {
        return;
      }

      if (event.repeat) {
        if (event.code === 'Space' || event.key === ' ') {
          event.preventDefault();
        }
        return;
      }

      if (event.code === 'Space' || event.key === ' ') {
        event.preventDefault();
        current.onTogglePlay();
        return;
      }

      const lower = event.key.toLowerCase();
      if (lower === 'm') {
        event.preventDefault();
        current.onToggleMute();
      } else if (lower === 'r') {
        event.preventDefault();
        current.onSurpriseMix();
      } else if (lower === 'f' && !current.isMini) {
        event.preventDefault();
        current.onToggleZen();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);
}
