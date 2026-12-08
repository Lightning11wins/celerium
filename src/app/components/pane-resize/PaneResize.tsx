/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import React, { CSSProperties, PointerEvent, useRef, useState } from 'react';
import { pxToRem, toRem } from 'folds';
import { useSetting } from '../../state/hooks/settings';
import * as css from './PaneResize.css';

export type PaneWidthSetting = 'roomListWidth' | 'sidePaneWidth' | 'membersDrawerWidth';

// Widths are in the px units toRem takes, so they scale with page zoom.
const PANE_WIDTHS: Record<PaneWidthSetting, { initial: number; min: number; maxVw: number }> = {
  roomListWidth: { initial: 256, min: 200, maxVw: 30 },
  sidePaneWidth: { initial: 496, min: 320, maxVw: 50 },
  membersDrawerWidth: { initial: 266, min: 200, maxVw: 40 },
};

/** Style that sizes a resizable pane and lets a PaneResizeHandle child sit on its edge. */
export const usePaneWidthStyle = (setting: PaneWidthSetting): CSSProperties => {
  const [width] = useSetting(setting);
  const { initial, maxVw } = PANE_WIDTHS[setting];

  return {
    position: 'relative',
    width: toRem(width ?? initial),
    maxWidth: `${maxVw}vw`,
  };
};

type PaneResizeHandleProps = {
  setting: PaneWidthSetting;
  edge: 'left' | 'right';
};

/**
 * Drag handle on the `edge` of its parent pane, which must use usePaneWidthStyle(setting).
 * Double-click restores the initial width.
 */
export function PaneResizeHandle({ setting, edge }: PaneResizeHandleProps) {
  const [, setWidth] = useSetting(setting);
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef<{ x: number; width: number }>();

  const handlePointerDown = (evt: PointerEvent<HTMLDivElement>) => {
    const pane = evt.currentTarget.parentElement;
    if (evt.button !== 0 || !pane) return;
    evt.preventDefault();
    evt.currentTarget.setPointerCapture(evt.pointerId);
    dragStartRef.current = { x: evt.clientX, width: pane.getBoundingClientRect().width };
    setDragging(true);
  };

  const handlePointerMove = (evt: PointerEvent<HTMLDivElement>) => {
    const start = dragStartRef.current;
    if (!start) return;
    const { min, maxVw } = PANE_WIDTHS[setting];
    const remPx = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const unitPx = pxToRem(1) * remPx;

    const dx = evt.clientX - start.x;
    const screenWidth = start.width + (edge === 'right' ? dx : -dx);
    const maxWidth = (window.innerWidth * maxVw) / 100;
    const clamped = Math.max(min * unitPx, Math.min(screenWidth, maxWidth));
    setWidth(Math.round(clamped / unitPx));
  };

  const handlePointerEnd = () => {
    dragStartRef.current = undefined;
    setDragging(false);
  };

  return (
    <div
      className={css.PaneResizeHandle({ edge })}
      data-dragging={dragging}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onDoubleClick={() => setWidth(undefined)}
    />
  );
}
