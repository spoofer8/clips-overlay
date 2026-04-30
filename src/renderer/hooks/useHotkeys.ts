import { useEffect } from 'react';

export interface Hotkey {
  combo: string; // e.g. 'Space', 'KeyJ', 'Comma', 'KeyI', 'Digit1'
  handler: (e: KeyboardEvent) => void;
  preventDefault?: boolean;
  withMeta?: boolean;
  withShift?: boolean;
  ignoreInputs?: boolean;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    target.isContentEditable
  );
}

export function useHotkeys(hotkeys: Hotkey[]): void {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      for (const hk of hotkeys) {
        if (hk.combo !== e.code) continue;
        if (hk.ignoreInputs !== false && isEditableTarget(e.target)) continue;
        if ((hk.withMeta ?? false) !== (e.metaKey || e.ctrlKey)) continue;
        if ((hk.withShift ?? false) !== e.shiftKey) continue;
        if (hk.preventDefault !== false) e.preventDefault();
        hk.handler(e);
        break;
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [hotkeys]);
}
