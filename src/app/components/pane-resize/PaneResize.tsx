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

type PaneWidth = {
  initial: number;
  min: number;
  /**
   * Largest width: a share of the viewport, or the parent's width minus room kept for the
   * main view. A pane of the second kind snaps to 'fill' when dragged past it, hiding the main view.
   */
  max: { vw: number } | { mainMin: number };
};

// Widths are in the px units toRem takes, so they scale with page zoom.
const PANE_WIDTHS: Record<PaneWidthSetting, PaneWidth> = {
  roomListWidth: { initial: 256, min: 200, max: { vw: 30 } },
  sidePaneWidth: { initial: 496, min: 320, max: { mainMin: 360 } },
  membersDrawerWidth: { initial: 266, min: 200, max: { vw: 40 } },
};

/** How far past its max width a pane is dragged before it snaps to 'fill'. */
const FILL_SNAP = 96;

const maxWidthStyle = ({ max }: PaneWidth): string =>
  'vw' in max ? `${max.vw}vw` : `calc(100% - ${toRem(max.mainMin)})`;

/** Style that sizes a resizable pane and lets a PaneResizeHandle child sit on its edge. */
export const usePaneWidthStyle = (setting: PaneWidthSetting): CSSProperties => {
  const [width] = useSetting(setting);
  const pane = PANE_WIDTHS[setting];

  if (width === 'fill') return { position: 'relative', width: '100%' };
  return {
    position: 'relative',
    width: toRem(width ?? pane.initial),
    maxWidth: maxWidthStyle(pane),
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
  const [width, setWidth] = useSetting(setting);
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
    const pane = evt.currentTarget.parentElement;
    if (!start || !pane?.parentElement) return;
    const { min, max } = PANE_WIDTHS[setting];
    const remPx = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const unitPx = pxToRem(1) * remPx;

    const dx = evt.clientX - start.x;
    const screenWidth = start.width + (edge === 'right' ? dx : -dx);
    const maxWidth =
      'vw' in max
        ? (window.innerWidth * max.vw) / 100
        : pane.parentElement.getBoundingClientRect().width - max.mainMin * unitPx;
    if ('mainMin' in max && screenWidth > maxWidth + FILL_SNAP * unitPx) {
      setWidth('fill');
      return;
    }
    const clamped = Math.max(min * unitPx, Math.min(screenWidth, maxWidth));
    setWidth(Math.round(clamped / unitPx));
  };

  const handlePointerEnd = () => {
    dragStartRef.current = undefined;
    setDragging(false);
  };

  return (
    <div
      className={css.PaneResizeHandle({ edge, inset: width === 'fill' })}
      data-dragging={dragging}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onDoubleClick={() => setWidth(undefined)}
    />
  );
}
