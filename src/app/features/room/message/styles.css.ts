/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import { style } from '@vanilla-extract/css';
import { DefaultReset, color, config, toRem } from 'folds';

export const MessageBase = style({
  position: 'relative',
});
export const MessageBaseBubbleCollapsed = style({
  paddingTop: 0,
});

export const MessageOptionsBase = style([
  DefaultReset,
  {
    position: 'absolute',
    top: toRem(-30),
    right: 0,
    zIndex: 1,
  },
]);
export const MessageOptionsBar = style([
  DefaultReset,
  {
    padding: config.space.S100,
  },
]);

export const BubbleAvatarBase = style({
  paddingTop: 0,
});

export const MessageAvatar = style({
  cursor: 'pointer',
});

export const MessageQuickReaction = style({
  minWidth: toRem(32),
});

export const MessageMenuGroup = style({
  padding: config.space.S100,
});

export const MessageMenuItemText = style({
  flexGrow: 1,
});

export const ReactionsContainer = style({
  selectors: {
    '&:empty': {
      display: 'none',
    },
  },
});

export const ReactionsTooltipText = style({
  wordBreak: 'break-word',
});

const ReaderAvatarSize = toRem(14);

export const MessageReaders = style([
  DefaultReset,
  {
    position: 'absolute',
    right: config.space.S400,
    bottom: 0,
    transform: 'translateY(50%)',
    zIndex: 1,
    display: 'flex',
    alignItems: 'center',
    height: ReaderAvatarSize,
    padding: 0,
    border: 'none',
    background: 'none',
    cursor: 'pointer',
  },
]);

export const MessageReaderAvatar = style({
  width: ReaderAvatarSize,
  height: ReaderAvatarSize,
  outline: `${config.borderWidth.B300} solid ${color.Background.Container}`,
  selectors: {
    '& + &': {
      marginLeft: toRem(-4),
    },
  },
});

export const MessageReadersCount = style({
  paddingLeft: config.space.S100,
  lineHeight: ReaderAvatarSize,
});
