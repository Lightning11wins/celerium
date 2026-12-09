/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import { recipe } from '@vanilla-extract/recipes';
import { color, config, toRem } from 'folds';

export const PaneResizeHandle = recipe({
  base: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    zIndex: 1,
    width: toRem(8),
    cursor: 'col-resize',
    touchAction: 'none',
    '::after': {
      content: '""',
      position: 'absolute',
      top: 0,
      bottom: 0,
      left: '50%',
      width: config.borderWidth.B500,
      transform: 'translateX(-50%)',
      transition: 'background-color 100ms',
    },
    selectors: {
      '&:hover::after': {
        backgroundColor: color.Primary.Main,
        transitionDelay: '200ms',
      },
      '&[data-dragging=true]::after': {
        backgroundColor: color.Primary.Main,
      },
    },
  },
  variants: {
    edge: {
      left: {
        left: 0,
        transform: 'translateX(-50%)',
      },
      right: {
        right: 0,
        transform: 'translateX(50%)',
      },
    },
    /** Keeps the handle inside the pane, clear of a neighbor's handle on the same edge. */
    inset: {
      true: {},
    },
  },
  compoundVariants: [
    { variants: { edge: 'left', inset: true }, style: { transform: 'translateX(50%)' } },
    { variants: { edge: 'right', inset: true }, style: { transform: 'translateX(-50%)' } },
  ],
});
