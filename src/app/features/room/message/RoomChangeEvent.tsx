/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import React, { ReactNode } from 'react';
import { as, IconSrc, Text } from 'folds';
import { EventContent, MessageBase, Time } from '../../../components/message';
import { MessageLayout, MessageSpacing } from '../../../state/settings';
import * as css from './styles.css';

export type RoomChangeEventProps = {
  icon: IconSrc;
  body: ReactNode;
  ts: number;
  messageLayout: MessageLayout;
  messageSpacing: MessageSpacing;
  hour24Clock: boolean;
  dateFormatString: string;
  highlight?: boolean;
};

/** A one-line timeline row describing a change to the room. */
export const RoomChangeEvent = as<'div', RoomChangeEventProps>(
  (
    {
      icon,
      body,
      ts,
      messageLayout,
      messageSpacing,
      hour24Clock,
      dateFormatString,
      highlight,
      ...props
    },
    ref
  ) => (
    <MessageBase
      className={css.MessageBase}
      space={messageSpacing}
      autoCollapse
      highlight={highlight}
      {...props}
      ref={ref}
    >
      <EventContent
        messageLayout={messageLayout}
        time={
          <Time
            ts={ts}
            compact={messageLayout === MessageLayout.Compact}
            hour24Clock={hour24Clock}
            dateFormatString={dateFormatString}
          />
        }
        iconSrc={icon}
        content={
          <Text size="T300" priority="400">
            {body}
          </Text>
        }
      />
    </MessageBase>
  )
);
