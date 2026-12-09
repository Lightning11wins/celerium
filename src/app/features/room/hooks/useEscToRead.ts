import { MutableRefObject, useCallback, useEffect } from 'react';
import { isKeyHotkey } from 'is-hotkey';
import { useClient } from '../../../hooks/useClient';
import { useRoom } from '../../../hooks/useRoom';
import { useKeyDown } from '../../../hooks/useKeyDown';
import { editableActiveElement } from '../../../utils/dom';

// Dismiss callbacks of the "New" dividers on screen.
const visibleNewDividers = new Set<() => void>();

/** Lets Escape call dismiss while visible. */
export const useEscToDismissNewDivider = (visible: boolean, dismiss: () => void) => {
  useEffect(() => {
    if (!visible) return undefined;
    visibleNewDividers.add(dismiss);
    return () => {
      visibleNewDividers.delete(dismiss);
    };
  }, [visible, dismiss]);
};

/** Dismisses every "New" divider on screen. Returns whether there were any. */
export const dismissVisibleNewDividers = (): boolean => {
  if (visibleNewDividers.size === 0) return false;
  Array.from(visibleNewDividers).forEach((dismiss) => dismiss());
  return true;
};

export const useEscToReadRoom = (
  threadFocusRef: MutableRefObject<boolean>,
  markAsRead: () => void
) => {
  useKeyDown(
    window,
    useCallback(
      (evt) => {
        if (!isKeyHotkey('escape', evt)) return;
        if (editableActiveElement()) return;
        if (dismissVisibleNewDividers()) {
          evt.stopImmediatePropagation();
          return;
        }

        if (!threadFocusRef.current) {
          markAsRead();
        }
      },
      [threadFocusRef, markAsRead]
    )
  );
};

export const useEscToReadThread = (
  threadFocusRef: MutableRefObject<boolean>,
  markAsRead: () => void
) => {
  const ct = useClient();
  const roomId = useRoom();

  useKeyDown(
    window,
    useCallback(
      (evt) => {
        if (!isKeyHotkey('escape', evt)) return;
        if (editableActiveElement()) return;
        if (dismissVisibleNewDividers()) {
          evt.stopImmediatePropagation();
          return;
        }

        if (threadFocusRef.current) {
          markAsRead();
          ct.roomToTimeline.read.get(roomId)?.closeThread();
        }
      },
      [ct, roomId, threadFocusRef, markAsRead]
    )
  );
};
