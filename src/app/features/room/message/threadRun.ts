/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import { MessageEventWithoutRoomId } from 'neurone/lib/api/types';
import { getEventRun, getThreadId } from '../../../utils/room';
import { inSameDay } from '../../../utils/time';

/**
 * Returns the indexes of the first and last event in the run of thread replies containing
 * `events[index]`: consecutive replies on the same day, split where the timeline reaches
 * `unreadTs`.
 */
export const getThreadRun = (
  events: MessageEventWithoutRoomId[],
  index: number,
  unreadTs?: number
): [number, number] =>
  getEventRun(
    events,
    index,
    (a, b) =>
      !!getThreadId(a) &&
      !!getThreadId(b) &&
      inSameDay(a.origin_server_ts, b.origin_server_ts) &&
      !(unreadTs !== undefined && a.origin_server_ts < unreadTs && unreadTs <= b.origin_server_ts)
  );

export type ThreadLine = {
  threadId: string;
  /** Index of the line's last event. */
  item: number;
  events: MessageEventWithoutRoomId[];
};

/**
 * Groups the thread replies in `events[first..last]` that pass `isShown` into lines of
 * consecutive replies to one thread.
 */
export const getThreadLines = (
  events: MessageEventWithoutRoomId[],
  first: number,
  last: number,
  isShown: (event: MessageEventWithoutRoomId) => boolean
): ThreadLine[] => {
  const lines: ThreadLine[] = [];
  for (let item = first; item <= last; item += 1) {
    const event = events[item];
    const threadId = getThreadId(event);
    if (threadId && isShown(event)) {
      const line: ThreadLine | undefined = lines[lines.length - 1];
      if (line?.threadId === threadId) {
        line.item = item;
        line.events.push(event);
      } else {
        lines.push({ threadId, item, events: [event] });
      }
    }
  }
  return lines;
};
