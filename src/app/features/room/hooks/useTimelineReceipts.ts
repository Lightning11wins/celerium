/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import { useMemo } from 'react';
import { MessageEventWithoutRoomId } from 'neurone/lib/api/types';
import { useRoomReceipts } from '../../../hooks/useEventReceipts';
import { ThreadId } from '../../../../types/matrix/room';
import { getThreadId } from '../../../utils/room';
import { isStateEvent } from '../message/roomChange';

export type TimelineReceipt = {
  userId: string;
  eventId: string;
  ts: number;
};

/**
 * Latest read receipt of each user in one thread of the room. A user whose newest message in
 * `events` is later than their receipt, or who has no receipt, gets a receipt on that message.
 */
export const useTimelineReceipts = (
  roomId: string,
  events: MessageEventWithoutRoomId[],
  threadId?: string
): TimelineReceipt[] => {
  const receipts = useRoomReceipts(roomId, threadId);

  return useMemo(() => {
    const thread = threadId ?? ThreadId.Main;
    const eventToTs = new Map<string, number>();
    const userToNewestMessage = new Map<string, MessageEventWithoutRoomId>();
    events.forEach((event) => {
      eventToTs.set(event.event_id, event.origin_server_ts);
      if (isStateEvent(event) || (getThreadId(event) ?? ThreadId.Main) !== thread) return;
      userToNewestMessage.set(event.sender, event);
    });

    const userToReceipt = new Map<string, TimelineReceipt>(receipts.map((r) => [r.userId, r]));
    userToNewestMessage.forEach((event, userId) => {
      const receipt = userToReceipt.get(userId);
      const readTs = receipt && (eventToTs.get(receipt.eventId) ?? receipt.ts);
      if (readTs !== undefined && readTs >= event.origin_server_ts) return;
      userToReceipt.set(userId, { userId, eventId: event.event_id, ts: event.origin_server_ts });
    });

    return [...userToReceipt.values()];
  }, [receipts, events, threadId]);
};
